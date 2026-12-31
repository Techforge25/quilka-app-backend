const Book = require("../models/bookModel");
const ApiResponse = require("../utils/ApiResponse");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const validatePayload = require("../utils/validatePayload");
const { createBookValidator, uploadManualFrontOrCoverImageValidator, reviewCreditsValidator } = require("../validators/bookValidator");
const { isValidObjectId, startSession } = require("mongoose");
const convertToMongoId = require("../utils/convertToMongoId");
const { emptyList, consumptionType } = require("../constants");
const llm = require("../service/llmService");
const { promptGuideForCoverImage, promptGuideForFrontImage, promptGuideForStoryPromptValidation } = require("../utils/promptGuide");
const { uploadToCloudinary } = require("../utils/cloudinary");
const Spread = require("../models/spreadModel");
const { customPromptValidatorForFrontAndCover } = require("../validators/illustrationValidator");
const { getCache, setCache, deleteMultiCaches } = require("../redis/redisHelpers");
const { redis } = require("../redis/connection");
const { markNotFoundCache } = require("../utils/markNotFoundCache");
const { getNotFoundKey } = require("../utils/redisKeys");
const { saveTokenConsumption } = require("../utils/saveTokenConsumption");
const { computeImageGenerationCost } = require("../utils/costComputation");
const generateQRCode = require("../utils/generateQRCode");
const User = require("../models/userModel");
const Package = require("../models/packageModel");
const FreeCredit = require("../models/freeCreditModel");

// Review credits
const reviewCredits = asyncHandler(async (request, response, next) => {
    const userId = request.user._id;

    // Sanitize payload
    const { selectedSpreads } = validatePayload(reviewCreditsValidator, request.body) || {};

    // Fetch available spreads from cache
    const key = `users:${userId}:spreads`;
    let availableSpreads = await getCache(key);
    if(!availableSpreads)
    {
        // Get from DB
        const user = await User.findById(userId).select("-_id wallet.spreads").lean();
        if(!user) throw new ApiError(404, "Wallet not found associated with this account");
        availableSpreads = user.wallet.spreads;
        await setCache(key, availableSpreads, 5);
    }

    // Pass to recommended package controller
    if(availableSpreads < selectedSpreads)
    {
        request.payload = { availableSpreads, selectedSpreads };
        return next();
    }

    // Payload
    const payload = {
        recommended: false,
        selectedSpreads,
        availableSpreads,
        remainingSpreadsAfterThisBook: availableSpreads - selectedSpreads
    };

    // Response
    return response.status(200).json(new ApiResponse(200, payload, "Credits review info has been fetched"));
});

// Recommend package
const recommendPackage = asyncHandler(async (request, response) => {
    // Get metadata
    const { availableSpreads, selectedSpreads } = request.payload;

    // Get packages from cache & free credits
    let [packages, freeCredits] = await Promise.all([
        getCache("packages"),
        getCache("freeCredits")
    ]);
   
    // Get packages from DB
    if(!packages)
    {
        packages = await Package.find({ type: "spreads" }).select("productId name quantity").sort("quantity").lean();
        await setCache("packages", packages, 60 * 24);
    }
    if(!packages.length) throw new ApiError(404, "No recommended package found");

    // Get free credits from DB
    if(!freeCredits)
    {
        freeCredits = await FreeCredit.findOne({}).select("credits").lean();
        if(!freeCredits) throw new ApiError(404, "Free regeneration credits allowance not found");
        await setCache("freeCredits", freeCredits, 60 * 24 * 7);
    }

    // Calculate spreads needed
    const neededSpreads = selectedSpreads - availableSpreads;

    // Payload
    const payload = {
        recommended: true,
        recommendedPackage: packages.find(package => package.quantity >= neededSpreads),
        selectedSpreads,
        availableSpreads,
        neededSpreads,
        freeCredits: freeCredits.credits
    };

    // Response
    return response.status(200).json(new ApiResponse(200, payload, "Credits review info has been fetched"));
});

// Create book in custom
const createBookInCustom = asyncHandler(async (request, response, next) => {
    const userId = request.user._id;

    // Get validated payload
    const { mode, title, authorName, spreadsCount, ageGroup, bookSize, spreadSize, 
    textStyle, illustrationStyle, language, spreads } = validatePayload(createBookValidator, request.body) || {};

    // Validate spreads
    const user = await User.findById(userId).select("wallet");
    if(!user) throw new ApiError(404, "User not found");
    if(user.wallet.spreads < spreads.length) throw new ApiError(403, "You've reached your spreads limit. Please purchase more to continue");

    // Pass to AI
    if(mode === "AI") return next();

    // Validate spreads config (Content must not be empty)
    spreads.forEach((spread, index) => {
        const spreadNo = index + 1;
        if(!spread.content) throw new ApiError(400, `Spread ${spreadNo} content is missing`);
        if(spread.content.length < 3) throw new ApiError(400, `Content length must not be less than 3 for Spread ${spreadNo}`);
        if(spread.content.length > spread.characterLimit) throw new ApiError(400, `Character limit exceeded for Spread ${spreadNo}`);
    });

    // Start transactional queries
    const dbSession = await startSession();
    let bookId = null;
    try
    {
        dbSession.startTransaction();

        // Create book
        const [book] = await Book.create([{ 
            userId, 
            mode, 
            title, 
            authorName, 
            spreadsCount,
            ageGroup, 
            bookSize, 
            spreadSize,
            textStyle,
            illustrationStyle,
            language,
            status: "draft",
            draftStage: 1
        }], { session: dbSession });
        if(!book) throw new ApiError(500, "Failed to create book in Custom Mode");
        bookId = book._id;

        // Deduct spreads
        const result = await User.updateOne(
            { _id: userId, "wallet.spreads": { $gte: Number(spreads.length) } }, 
            { $inc: { "wallet.spreads": -Number(spreads.length) } },
            { session: dbSession }
        );
        if(result.matchedCount === 0) throw new ApiError(403, "Insufficient spreads balance");

        // Map Book ID
        const spreadConfig = spreads.map((spread) => ({ ...spread, bookId }));

        // Create spreads
        await Spread.insertMany(spreadConfig, { session: dbSession });

        // Commit transaction
        await dbSession.commitTransaction();
    }
    catch(error)
    {
        await dbSession.abortTransaction();
        throw new ApiError(500, error.message);
    }
    finally
    {
        dbSession.endSession();
    }

    // Delete cache
    await deleteMultiCaches(`books:${bookId}*`, `books:${userId}*`, `users:${userId}*`);

    // Response
    return response.status(201).json(new ApiResponse(201, { bookId }, "Book has been created in Custom Mode!"));
});

// Create book in AI
const createBookInAI = asyncHandler(async (request, response) => {
    const userId = request.user._id;

    // Get validated payload
    const { mode, title, authorName, prompt, spreadsCount, ageGroup, bookSize, spreadSize, 
    textStyle, illustrationStyle, language, spreads } = validatePayload(createBookValidator, request.body) || {};

    // Validate story prompt
    const validationPrompt = promptGuideForStoryPromptValidation({ prompt });
    const aiModel = llm.model.text["gemini-3.5-flash-lite"];
    const validation = await llm.validateStoryPrompt(validationPrompt, aiModel);
    if(!validation.isValid) throw new ApiError(400, "Please enter an idea related to a children's storybook");    

    // Validate spreads config (Content must be empty)
    spreads.forEach((spread, index) => {
        const spreadNo = index + 1;
        if(spread.content !== null) throw new ApiError(400, `Spread ${spreadNo} content must be null in AI Mode`);
    });

    // Start transactional queries
    const dbSession = await startSession();
    let bookId = null;
    try
    {
        dbSession.startTransaction();

        // Create book
        const [book] = await Book.create([{
            userId, 
            mode, 
            title, 
            authorName, 
            prompt,
            spreadsCount,
            ageGroup, 
            bookSize, 
            spreadSize,
            textStyle,
            illustrationStyle,
            language,
            status: "draft",
            draftStage: 1
        }], { session: dbSession });
        if(!book) throw new ApiError(500, "Failed to create book in AI Mode");
        bookId = book._id;

        // Deduct spreads
        const result = await User.updateOne(
            { _id: userId, "wallet.spreads": { $gte: Number(spreads.length) } }, 
            { $inc: { "wallet.spreads": -Number(spreads.length) } },
            { session: dbSession }
        );
        if(result.matchedCount === 0) throw new ApiError(403, "Insufficient spreads balance");

        // Map Book ID
        const spreadConfig = spreads.map((spread) => ({ ...spread, bookId }));

        // Create spreads
        await Spread.insertMany(spreadConfig, { session: dbSession });        

        // Commit transaction
        await dbSession.commitTransaction();
    }
    catch(error)
    {
        await dbSession.abortTransaction();
        throw new ApiError(500, error.message);
    }
    finally
    {
        dbSession.endSession();
    }

    // Delete cache
    await deleteMultiCaches(`books:${bookId}*`, `books:${userId}*`, `users:${userId}*`);

    // Response
    return response.status(201).json(new ApiResponse(201, { bookId }, "Book has been created in AI Mode!"));
});

 // Fetch my books
const fetchMyBooks = asyncHandler(async (request, response) => {
    const { page = 1, limit = 10, search = "", status = "all" } = request.query;
    const userId = convertToMongoId(request.user._id);

    // Sanitize status key
    if(status && !["all", "draft", "published"].includes(status)) throw new ApiError(400, "Invalid book status provided");

    // Base filter
    const baseFilter = {};
    if(search) baseFilter.title = { $regex: search, $options: "i" };

    // Status filter
    if(status.toLowerCase() === "all")
    {
        baseFilter.status = { $in: ["draft", "published"] };
    }
    else
    {
        baseFilter.status = status;
    }

    // Get from cache
    const key = `books:${userId}:page:${page}:limit:${limit}:search:${search.toLowerCase()}:status:${status}`;
    let books = await getCache(key);
    if(!books)
    {
        // Get from DB
        books = await Book.aggregatePaginate([
            // Match
            { $match: { userId, ...baseFilter } },

            // Lookup spreads
            {
                $lookup: {
                    from: "spreads",
                    localField: "_id",
                    foreignField: "bookId",
                    as: "spreads",
                    pipeline: [{ $project: { _id: 0, content: 1 } }]
                }
            },

            // Add fields
            {
                $addFields: {
                    hasStoryGenerated: {
                        $anyElementTrue: {
                            $map: {
                                input: "$spreads",
                                as: "spread",
                                in: {
                                    $and: [
                                        { $ne: ["$$spread.content", null] },
                                        { $ne: ["$$spread.content", ""] }
                                    ]
                                }
                            }
                        }
                    }
                }
            },

            // Sort
            { $sort: { updatedAt: -1 } },

            // Projection
            {
                $project: {
                    mode: 1,
                    title: 1,
                    authorName: 1,
                    frontImage: 1,
                    pages: {
                        $multiply: ["$spreadsCount", 2]
                    },
                    status: 1,
                    draftStage: 1,
                    hasStoryGenerated: 1
                }
            }
        ], { page, limit });
        await setCache(key, books, 1);
    }

    // Validate
    if(!books.totalDocs) return response.status(200).json(new ApiResponse(200, emptyList, "No books found"));

    // Response
    return response.status(200).json(new ApiResponse(200, books, "Books have been fetched"));
});

// View book
const viewBook = asyncHandler(async (request, response) => {
    const userId = request.user._id;

    // Sanitize book ID
    const { bookId } = request.params;
    if(!isValidObjectId(bookId)) throw new ApiError(400, "Invalid Book ID");

    // Get book from cache
    const key = `books:${bookId}:viewBook`;
    let book = await getCache(key);
    if(!book)
    {
        // Track not found attempts
        const notFoundKey = getNotFoundKey(request);
        await markNotFoundCache(notFoundKey);

        // Get from DB
        [book] = await Book.aggregate([
            // Match
            { $match: { _id: convertToMongoId(bookId) } },

            // Lookup spreads
            {
                $lookup: {
                    from: "spreads",
                    localField: "_id",
                    foreignField: "bookId",
                    as: "spreads"
                }
            },

            // Add fields to calculate total story characters & illustrations
            {
                $addFields: {
                    totalCharacters: { $sum: "$spreads.characterLimit" },
                    totalIllustrations: { $sum: "$spreads.illustrationLimit" },
                    totalSpreads: { $size: "$spreads" },
                    price: { $multiply: ["$spreadsCount", 2] }
                }
            },

            // Add book length
            {
                $addFields: {
                    bookLength: {
                        spreads: "$totalSpreads",
                        pages: { $multiply: ["$totalSpreads", 2] }
                    },
                }
            },

            // Projection
            {
                $project: {
                    userId: 1,
                    mode: 1,
                    title: 1,
                    authorName: 1,
                    bookLength: 1,
                    ageGroup: 1,
                    illustrationStyle: 1,
                    language: 1,
                    totalCharacters: 1,
                    totalIllustrations: 1,
                    price: 1
                }
            }
        ]);
        if(!book)
        {
            // Track attempts
            const attempts = await redis.incr(notFoundKey);
            if(attempts === 1) await redis.expire(notFoundKey, 60 * 5);
            throw new ApiError(404, "Book not found");
        }
        await setCache(key, book, 20);
    }

    // Authorization check
    if(String(userId) !== String(book.userId)) throw new ApiError(403, "You are not authorized to view this book");

    // Exclude property
    delete book.userId;

    // Response
    return response.status(200).json(new ApiResponse(200, book, "Book has been fetched"));
});

// View book content
const viewBookContent = asyncHandler(async (request, response) => {
    const userId = request.user._id;

    // Sanitize book ID
    const { bookId } = request.params;
    if(!isValidObjectId(bookId)) throw new ApiError(400, "Invalid Book ID");

    // Get from cache
    const key = `books:${bookId}:viewBookContent`;
    let book = await getCache(key);
    if(!book)
    {
        // Track not found attempts
        const notFoundKey = getNotFoundKey(request);
        await markNotFoundCache(notFoundKey);

        // Get from DB
        [book] = await Book.aggregate([
            // Match
            { $match: { _id: convertToMongoId(bookId) } },

            // Lookup spreads
            {
                $lookup: {
                    from: "spreads",
                    localField: "_id",
                    foreignField: "bookId",
                    as: "spreads",
                    pipeline: [{ $project: { content: 1, characterLimit: 1, illustrationLimit: 1 } }]
                }
            },

            // Lookup user
            {
                $lookup: {
                    from: "users",
                    localField: "userId",
                    foreignField: "_id",
                    as: "user"
                }
            },
            
            // Unwind
            { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },

            // Add fields to calculate total story characters & illustration
            {
                $addFields: {
                    totalCharacters: { $sum: "$spreads.characterLimit" },
                    totalIllustrations: { $sum: "$spreads.illustrationLimit" },
                    totalSpreads: { $size: "$spreads" },
                    bookLength: {
                        spreads: "$spreadsCount",
                        pages: { $multiply: ["$spreadsCount", 2] },
                    },
                    regenerations: "$user.wallet.regenerations"
                }
            },

            // Add book length
            {
                $addFields: {
                    bookLength: {
                        spreads: "$totalSpreads",
                        pages: { $multiply: ["$totalSpreads", 2] }
                    },                    
                }
            },

            // Add field to determine whether story generated or not
            {
                $addFields: {
                    hasStoryGenerated: {
                        $anyElementTrue: {
                            $map: {
                                input: "$spreads",
                                as: "spread",
                                in: {
                                    $and: [
                                        { $ne: ["$$spread.content", null] },
                                        { $ne: ["$$spread.content", ""] }
                                    ]
                                }
                            }
                        }
                    }
                }
            },            

            // Projection
            {
                $project: {
                    userId: 1,
                    authorName: 1,
                    frontImage: 1,
                    title: 1,
                    bookLength: 1,
                    totalCharacters: 1,
                    totalIllustrations: 1,
                    status: 1,
                    draftStage: 1,
                    spreads: { content: 1, characterLimit: 1 },
                    regenerations: 1,
                    hasStoryGenerated: 1
                }
            }
        ]);
        if(!book)
        {
            // Track attempts
            const attempts = await redis.incr(notFoundKey);
            if(attempts === 1) await redis.expire(notFoundKey, 60 * 5);
            throw new ApiError(404, "Book content not found");
        }
        await setCache(key, book, 20);
    }

    // Validate
    if(String(userId) !== String(book.userId)) throw new ApiError(403, "You are not authorized to view this book content");

    // Exclude property
    delete book.userId;

    // Response
    return response.status(200).json(new ApiResponse(200, book, "Book content has been fetched"));
});

// Create book front and cover images
const createFrontAndCoverImages = asyncHandler(async (request, response, next) => {
    const userId = request.user._id;

    // Sanitize book ID
    const { bookId } = request.params;
    if(!isValidObjectId(bookId)) throw new ApiError(400, "Invalid Book ID");

    // Find book and spreads
    const [book, spreads] = await Promise.all([
        Book.findById(bookId),
        Spread.find({ bookId }).select("-_id content illustrationURL").lean()
    ]);

    // Validate
    if(!book) throw new ApiError(404, "Book not found");
    if(String(userId) !== String(book.userId)) throw new ApiError(403, "You are not authorized to generate front and cover images for this book");
    if(book.status !== "draft") throw new ApiError(400, "Front and cover images can only be generated in draft state");
    if(book.draftStage !== 3) throw new ApiError(403, "Book should be in draft stage 3 before generating front and cover images");

    // Story content
    const storyContent = spreads.map(spread => spread.content.trim()).join(" ");

    // Get previous images chunks as a reference
    const previousReferenceImages = spreads.filter(spread => spread.illustrationURL).map(spread => spread.illustrationURL);

    // Pass control to regenerate front and cover image controller
    if(book.frontImage || book.backImage)
    {
        request.payload = { book, storyContent, previousReferenceImages };
        return next();
    }

    // Prompt for front image
    const frontPrompt = promptGuideForFrontImage({
        bookTitle: book.title,
        content: storyContent,
        size: book.spreadSize,
        illustrationStyle: book.illustrationStyle
    });

    // Prompt for cover image
    const coverPrompt = promptGuideForCoverImage({
        authorName: book.authorName,
        content: storyContent,
        size: book.spreadSize,
        illustrationStyle: book.illustrationStyle
    });
    const aiModel = llm.model.image["gemini-3.1-flash-lite-image"];

    // LLM Response
    const llmResponse = await llm.generateFrontAndCoverImages(frontPrompt, coverPrompt, aiModel, previousReferenceImages);
    const { frontImageBuffer, coverImageBuffer, frontCandidatesTokensDetails, coverCandidatesTokensDetails } = llmResponse;

    // Generate QR code
    const finalCoverImage = await generateQRCode(coverImageBuffer);

    // Compute image generation cost for front and cover combine
    const candidatesTokensDetails = [...frontCandidatesTokensDetails, ...coverCandidatesTokensDetails];
    const { usage, costing } = computeImageGenerationCost(aiModel, { ...llmResponse, candidatesTokensDetails });
    
    // Save token consumption
    await saveTokenConsumption(userId, bookId, aiModel, consumptionType.frontAndCover, 0, usage, costing);

    // Upload to cloudinary from illustration pipeline
    const [uploadFront, uploadCover] = await Promise.all([
        uploadToCloudinary(frontImageBuffer),
        uploadToCloudinary(finalCoverImage)
    ]);
    if(!uploadFront) throw new ApiError(500, "Failed to upload front image to cloudinary");
    if(!uploadCover) throw new ApiError(500, "Failed to upload cover image to cloudinary");

    // Get URLs
    const frontUrl = uploadFront.secure_url;
    const coverUrl = uploadCover.secure_url;

    // Save to db
    book.frontImage = frontUrl;
    book.backImage = coverUrl;
    await book.save();

    // Delete cache
    await deleteMultiCaches(`books:${bookId}*`, `books:${userId}*`, `users:${userId}*`);
    
    // Response
    return response.status(201).json(new ApiResponse(201, { frontUrl, coverUrl }, "Book front & cover images have been generated"));
});

// Regenerate front & cover images
const regenerateFrontAndCoverImages = asyncHandler(async (request, response) => {
    // Get metadata
    const userId = request.user._id;
    const { bookId } = request.params;    
    const { book, storyContent, previousReferenceImages } = request.payload;

    // Validate regenerations
    const user = await User.findById(userId).select("-_id wallet");
    if(!user) throw new ApiError(404, "User not found");
    if(user.wallet.regenerations <= 0) throw new ApiError(403, "You've reached your regeneration limit. Please purchase more to continue");

    // Prompt for front image
    const frontPrompt = promptGuideForFrontImage({
        bookTitle: book.title,
        content: storyContent,
        size: book.spreadSize,
        illustrationStyle: book.illustrationStyle
    });

    // Prompt for cover image
    const coverPrompt = promptGuideForCoverImage({
        authorName: book.authorName,
        content: storyContent,
        size: book.spreadSize,
        illustrationStyle: book.illustrationStyle
    });
    const aiModel = llm.model.image["gemini-3.1-flash-lite-image"];

    // LLM Response
    const llmResponse = await llm.generateFrontAndCoverImages(frontPrompt, coverPrompt, aiModel, previousReferenceImages);
    const { frontImageBuffer, coverImageBuffer, frontCandidatesTokensDetails, coverCandidatesTokensDetails } = llmResponse;

    // Generate QR code
    const finalCoverImage = await generateQRCode(coverImageBuffer);    

    // Compute image generation cost for front and cover combine
    const candidatesTokensDetails = [...frontCandidatesTokensDetails, ...coverCandidatesTokensDetails];
    const { usage, costing } = computeImageGenerationCost(aiModel, { ...llmResponse, candidatesTokensDetails });
    
    // Save token consumption
    await saveTokenConsumption(userId, bookId, aiModel, consumptionType.frontAndCover, 0, usage, costing);

    // Upload to cloudinary from illustration pipeline
    const [uploadFront, uploadCover] = await Promise.all([
        uploadToCloudinary(frontImageBuffer),
        uploadToCloudinary(finalCoverImage)
    ]);
    if(!uploadFront) throw new ApiError(500, "Failed to upload front image to cloudinary");
    if(!uploadCover) throw new ApiError(500, "Failed to upload cover image to cloudinary");

    // Get URLs
    const frontUrl = uploadFront.secure_url;
    const coverUrl = uploadCover.secure_url;

    // Start transactional queries
    const dbSession = await startSession();
    try
    {
        dbSession.startTransaction();
        await Book.updateOne(
            { _id: bookId, userId },
            { 
                $set: { frontImage: frontUrl, backImage: coverUrl }, 
                $inc: { regenerationsUsed: 1 } 
            },
            { session: dbSession }
        );

        // Deduct regenerations
        await User.updateOne(
            { _id: userId }, 
            { $inc: { "wallet.regenerations": -1 } },
            { session: dbSession }
        );

        // Commit transaction
        await dbSession.commitTransaction();
    }
    catch(error)
    {
        await dbSession.abortTransaction();
        throw new ApiError(500, error.message);
    }
    finally
    {
        dbSession.endSession();
    }

    // Payload
    const payload = {
        regenerations: user.wallet.regenerations -1,
        frontUrl,
        coverUrl
    };

    // Delete cache
    await deleteMultiCaches(`books:${bookId}*`, `books:${userId}*`, `users:${userId}*`);    
    
    // Response
    return response.status(201).json(new ApiResponse(201, payload, "Book front & cover images have been regenerated"));
});

// Create front or cover image with custom prompt
const createFrontOrCoverImageWithCustomPrompt = asyncHandler(async (request, response, next) => {
    const userId = request.user._id;

    // Sanitize ID
    const { bookId } = request.params;
    if(!isValidObjectId(bookId)) throw new ApiError(400, "Invalid Book ID");

    // Sanitize payload
    const { type, customPrompt, referenceImageURL } = validatePayload(customPromptValidatorForFrontAndCover, request.body) || {};

    // Find book and spreads
    const [book, spreads] = await Promise.all([
        Book.findById(bookId),
        Spread.find({ bookId }).select("-_id content illustrationURL").lean()
    ]);

    // Validate
    if(!book) throw new ApiError(404, "Book not found");
    if(String(userId) !== String(book.userId)) throw new ApiError(403, "You are not authorized to generate front and cover images for this book");
    if(book.status !== "draft") throw new ApiError(400, "Front and cover images can only be generated in draft state");
    if(book.draftStage !== 3) throw new ApiError(403, "Book should be in draft stage 3 before generating front and cover images");

    // Get previous images chunks as a reference
    const previousReferenceImages = spreads.filter(spread => spread.illustrationURL).map(spread => spread.illustrationURL);

    // Determine first time generation or regeneration
    if(type === "front" && book.frontImage)
    {
        request.payload = { type, customPrompt, referenceImageURL, previousReferenceImages, book };
        return next();
    }
    if(type === "cover" && book.backImage)
    {
        request.payload = { type, customPrompt, referenceImageURL, previousReferenceImages, book };
        return next();
    }    

    // Dynamic prompt
    let dynamicPrompt = null;
    if(type === "front")
    {
        // Prompt for front image
        dynamicPrompt = promptGuideForFrontImage({
            bookTitle: book.title,
            content: customPrompt,
            size: book.spreadSize,
            illustrationStyle: book.illustrationStyle
        });
    }
    else
    {
        dynamicPrompt = promptGuideForCoverImage({
            authorName: book.authorName,
            content: customPrompt,
            size: book.spreadSize,
            illustrationStyle: book.illustrationStyle
        });
    }
    const aiModel = llm.model.image["gemini-3.1-flash-lite-image"];

    // LLM Response
    const llmResponse = await llm.generateFrontOrCoverImageWithCustomPrompt(dynamicPrompt, aiModel, previousReferenceImages, referenceImageURL);
    const { imageBuffer } = llmResponse;

    // Generate QR code for cover
    const finalImageBuffer = type === "front" ? imageBuffer : await generateQRCode(imageBuffer);

    // Compute image generation cost
    const { usage, costing } = computeImageGenerationCost(aiModel, llmResponse);
    
    // Save token consumption
    await saveTokenConsumption(userId, bookId, aiModel, consumptionType[type], 0, usage, costing);

    // Upload to cloudinary from illustration pipeline
    const uploadResult = await uploadToCloudinary(finalImageBuffer);
    if(!uploadResult) throw new ApiError(500, "Failed to upload image to cloudinary");

    // Set dynamic keys for json payload
    const payload = {};
    if(type === "front")
    {
        payload.frontUrl = uploadResult.secure_url;
        book.frontImage = uploadResult.secure_url;
    }
    else
    {
        payload.coverUrl = uploadResult.secure_url;
        book.backImage = uploadResult.secure_url;
    }

    // Save to db
    await book.save();

    // Delete cache
    await deleteMultiCaches(`books:${bookId}*`, `books:${userId}*`, `users:${userId}*`);
    
    // Response
    return response.status(201).json(new ApiResponse(201, payload, `Book ${type} image has been generated with custom prompt`));     
});

// Regenerate front or cover image with custom prompt
const regenerateFrontOrCoverImageWithCustomPrompt = asyncHandler(async (request, response) => {
    // Get metadata
    const userId = request.user._id;
    const { bookId } = request.params;
    const { type, customPrompt, referenceImageURL, previousReferenceImages, book } = request.payload;

    // Validate regenerations
    const user = await User.findById(userId).select("-_id wallet");
    if(!user) throw new ApiError(404, "User not found");
    if(user.wallet.regenerations <= 0) throw new ApiError(403, "You've reached your regeneration limit. Please purchase more to continue");

    // Dynamic prompt
    let dynamicPrompt = null;
    if(type === "front")
    {
        // Prompt for front image
        dynamicPrompt = promptGuideForFrontImage({
            bookTitle: book.title,
            content: customPrompt,
            size: book.spreadSize,
            illustrationStyle: book.illustrationStyle
        });
    }
    else
    {
        dynamicPrompt = promptGuideForCoverImage({
            authorName: book.authorName,
            content: customPrompt,
            size: book.spreadSize,
            illustrationStyle: book.illustrationStyle
        });
    }
    const aiModel = llm.model.image["gemini-3.1-flash-lite-image"];

    // LLM Response
    const llmResponse = await llm.generateFrontOrCoverImageWithCustomPrompt(dynamicPrompt, aiModel, previousReferenceImages, referenceImageURL);
    const { imageBuffer } = llmResponse;

    // Generate QR code for cover
    const finalImageBuffer = type === "front" ? imageBuffer : await generateQRCode(imageBuffer);

    // Compute image generation cost
    const { usage, costing } = computeImageGenerationCost(aiModel, llmResponse);
    
    // Save token consumption
    await saveTokenConsumption(userId, bookId, aiModel, consumptionType[type], 0, usage, costing);

    // Upload to cloudinary from illustration pipeline
    const uploadResult = await uploadToCloudinary(finalImageBuffer);
    if(!uploadResult) throw new ApiError(500, "Failed to upload image to cloudinary");

    // Set dynamic keys for json payload
    const payload = { regenerations: user.wallet.regenerations -1 };
    if(type === "front")
    {
        payload.frontUrl = uploadResult.secure_url;
        book.frontImage = uploadResult.secure_url;
    }
    else
    {
        payload.coverUrl = uploadResult.secure_url;
        book.backImage = uploadResult.secure_url;
    }
    book.regenerationsUsed += 1;

    // Start transactional queries
    const dbSession = await startSession();
    try
    {
        dbSession.startTransaction();
        await book.save({ session: dbSession });

        // Deduct regenerations
        await User.updateOne(
            { _id: userId },
            { $inc: { "wallet.regenerations": -1 } },
            { session: dbSession }
        );

        // Commit transaction
        await dbSession.commitTransaction();
    }
    catch(error)
    {
        await dbSession.abortTransaction();
        throw new ApiError(500, error.message);
    }
    finally
    {
        dbSession.endSession();
    }

    // Delete cache
    await deleteMultiCaches(`books:${bookId}*`, `books:${userId}*`, `users:${userId}*`);    
    
    // Response
    return response.status(201).json(new ApiResponse(201, payload, `Book ${type} image has been regenerated with custom prompt`));      
});

// Publish book
const publishBook = asyncHandler(async (request, response) => {
    const userId = request.user._id;

    // Sanitize book ID
    const { bookId } = request.params;
    if(!isValidObjectId(bookId)) throw new ApiError(400, "Invalid Book ID");

    // Find book
    const book = await Book.findById(bookId);
    if(!book) throw new ApiError(404, "Book not found");

    // Validate
    if(String(userId) !== String(book.userId)) throw new ApiError(403, "You are not authorized to publish this book");
    if(book.status !== "draft") throw new ApiError(400, "Book must be in draft state before publish");
    if(book.draftStage !== 3) throw new ApiError(403, "Book must be in draft stage 3 before publish");

    // Save to db
    book.draftStage = 4;
    book.status = "published";
    await book.save();

    // Delete cache
    await deleteMultiCaches(`books:${bookId}*`, `books:${userId}*`);
    
    // Response
    return response.status(200).json(new ApiResponse(200, null, "Book has been published"));
});

// Fetch front and back images
const fetchFrontAndBackImages = asyncHandler(async (request, response) => {
    const userId = request.user._id;

    // Sanitize book ID
    const { bookId } = request.params;
    if(!isValidObjectId(bookId)) throw new ApiError(400, "Invalid Book ID");

    // Get from cache
    const key = `books:${bookId}:fetchFrontAndBackImages`;
    let book = await getCache(key);
    if(!book)
    {
        // Track not found attempts
        const notFoundKey = getNotFoundKey(request);
        await markNotFoundCache(notFoundKey);

        // Get from DB
        book = await Book.findById(bookId).select("userId status draftStage frontImage backImage");
        if(!book)
        {
            // Track attempts
            const attempts = await redis.incr(notFoundKey);
            if(attempts === 1) await redis.expire(notFoundKey, 60 * 5);
            throw new ApiError(404, "Book not found");
        }
        await setCache(key, book, 20);
    }

    // Validate
    if(String(userId) !== String(book.userId)) throw new ApiError(403, "You are not authorized to access this book");
    if(book.status !== "draft") throw new ApiError(400, "Book must be in draft state to view front and back images");
    if(book.draftStage !== 3) throw new ApiError(403, "Book must be in draft stage 3 to view front and back images");

    // Payload
    const payload = {
        frontImage: book.frontImage,
        backImage: book.backImage
    };

    // Response
    return response.status(200).json(new ApiResponse(200, payload, "Front and back images have been fetched"));
});

// Upload manual front or cover image
const uploadManualFrontOrCoverImage = asyncHandler(async (request, response) => {
    const userId = request.user._id;

    // Sanitize book ID
    const { bookId } = request.params;
    if(!isValidObjectId(bookId)) throw new ApiError(400, "Invalid Book ID");

    // Sanitize payload
    const { type, url } = validatePayload(uploadManualFrontOrCoverImageValidator, request.body) || {};    

    // Find book
    const book = await Book.findById(bookId);
    if(!book) throw new ApiError(404, "Book not found");

    // Validate
    if(String(userId) !== String(book.userId)) throw new ApiError(403, "You are not authorized to upload manual illustrations for this book");
    if(book.status !== "draft") throw new ApiError(400, "Manual illustration uploads allowed only in draft state");
    if(book.draftStage !== 3) throw new ApiError(403, "Book should be in draft stage 3 for uploading front and cover images");

    // Save to db
    if(type === "front") book.frontImage = url;
    else book.backImage = url;
    await book.save();

    // Delete cache
    await deleteMultiCaches(`books:${bookId}*`, `books:${userId}*`);

    // Response
    return response.status(200).json(new ApiResponse(200, null, `Book ${type} image has been uploaded`));
});

module.exports = { reviewCredits, recommendPackage, createBookInCustom, createBookInAI, fetchMyBooks, 
viewBook, viewBookContent, createFrontAndCoverImages, regenerateFrontAndCoverImages, 
createFrontOrCoverImageWithCustomPrompt, regenerateFrontOrCoverImageWithCustomPrompt, 
publishBook, fetchFrontAndBackImages, uploadManualFrontOrCoverImage };