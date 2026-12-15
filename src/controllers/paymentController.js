const Book = require("../models/bookModel");
const Regeneration = require("../models/regenerationModel");
const RevenueGeneration = require("../models/revenueGenerationModel");
const ApiResponse = require("../utils/ApiResponse");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const validatePayload = require("../utils/validatePayload");
const { isValidObjectId, startSession, Types } = require("mongoose");
const { payForBookValidator, payForRegenerationValidator } = require("../validators/paymentValidator");
const Package = require("../models/packageModel");
const { deleteMultiCaches } = require("../redis/redisHelpers");
const FreeCredit = require("../models/freeCreditModel");
const IapTransaction = require("../models/iapPurchaseModel");
const User = require("../models/userModel");
const { verifyAppleTransaction } = require("../utils/appleTransactionVerifier");

// Pay for book
const payForBook = asyncHandler(async (request, response) => {
    const userId = request.user._id;

    // Sanitize ID
    const { bookId } = request.params;
    if(!isValidObjectId(bookId)) throw new ApiError(400, "Invalid Book ID");

    // Sanitize payload
    const { price, paymentGateway, transactionId } = validatePayload(payForBookValidator, request.body) || {};

    // Fetch book & free credits
    const [book, freeCredits] = await Promise.all([
        Book.findById(bookId).select("userId status draftStage"),
        FreeCredit.findOne().select("-_id enable credits").lean()
    ]);

    // Validate edge cases
    if(!book) throw new ApiError(404, "Book not found");
    if(String(userId) !== String(book.userId)) throw new ApiError(403, "Forbidden! You are not authorized to access this book.");
    if(book.status !== "pending") throw new ApiError(403, "Forbidden! Payment has already been processed for this book");

    // Initialize credits
    const credits = freeCredits?.enable ? Number(freeCredits.credits) : 0;

    // Start transactional queries
    const dbSession = await startSession();
    try
    {
        dbSession.startTransaction();

        // Save to revenue generation
        await RevenueGeneration.create([{
            userId, 
            revenue: price, 
            sourceId: bookId, 
            sourceModel: "Book",
            paymentGateway, 
            transactionId, 
            status: "paid"
        }], { session: dbSession });

        // Mark book status as draft
        book.status = "draft";
        book.draftStage = 1;
        await book.save({ session: dbSession });

        // Add free regeneration credits to purchased book
        await Regeneration.create([{
            userId, 
            bookId, 
            limit: credits
        }], { session: dbSession });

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

    // Delete caches
    await deleteMultiCaches(`books:${bookId}*`, `books:${userId}*`, `users:${userId}:stats`, `payments*`);
    
    // Response
    return response.status(200).json(new ApiResponse(200, bookId, "Payment has been completed"));
});

// Pay for regenerations
const payForRegeneration = asyncHandler(async (request, response) => {
    const userId = request.user._id;
    const { bookId } = request.params;

    // Sanitize payload
    const { packageId, price, paymentGateway, transactionId } = validatePayload(payForRegenerationValidator, request.body) || {};    

    // Sanitize IDs
    if(!isValidObjectId(bookId)) throw new ApiError(400, "Invalid Book ID");
    if(!isValidObjectId(packageId)) throw new ApiError(400, "Invalid Package ID");

    // Find book and package
    const [book, package] = await Promise.all([
        Book.findById(bookId).select("userId status draftStage"),
        Package.findById(packageId).select("price credits").lean()
    ]);

    // Validate edge cases
    if(!book) throw new ApiError(404, "Book not found");
    if(!package) throw new ApiError(404, "Package not found");
    if(price !== Number(package.price)) throw new ApiError(400, "Price mismatch!");  
    if(String(userId) !== String(book.userId)) throw new ApiError(403, "Forbidden! You are not authorized to purchase regenerations for this book");
    if(book.status === "published") throw new ApiError(403, "Forbidden! You cannot purchase regenerations for published book");

    // Start db session
    const dbSession = await startSession();
    try
    {
        dbSession.startTransaction();

        // Update regenerations
        const regeneration = await Regeneration.findOneAndUpdate(
            { userId, bookId },
            { $inc: { limit: Number(package.credits) } },
            { returnDocument: 'after', session: dbSession }
        );

        // Save to revenue generation
        await RevenueGeneration.create([{
            userId,
            revenue: price,
            sourceId: regeneration._id,
            sourceModel: "Regeneration",
            packageId,
            paymentGateway,
            transactionId,
            status: "paid"
        }], { session: dbSession });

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

    // Delete caches
    await deleteMultiCaches(`books:${bookId}*`, `books:${userId}*`, `users:${userId}:stats`, `payments*`);
    
    // Response
    return response.status(200).json(new ApiResponse(200, null, "Payment has been completed"));
});

// Validate apple pay verification
const validateApplePayVerification = asyncHandler(async (request, response, next) => {
    const userId = request.user._id;
    
    // Validate
    const { signedTransaction } = request.body;
    if(!signedTransaction) throw new ApiError(400, "Signed transaction is required");

    // Verify transaction
    let transaction;
    try
    {
        transaction = await verifyAppleTransaction(signedTransaction);
    } 
    catch(error)
    {
        throw new ApiError(400, error.message);
    }

    console.log("Transaction details", transaction);

    // Validate transaction
    if(transaction.type !== "Consumable" || transaction.revocationDate) throw new ApiError(400, "Invalid or revoked Apple transaction");
    if(!transaction.transactionId) throw new ApiError(400, "Transaction ID is missing from transaction details");
    if(!transaction.productId) throw new ApiError(400, "Product ID is missing from transaction details");
    if(transaction.price == null) throw new ApiError(400, "Price is missing from transaction details");
    if(!transaction.currency) throw new ApiError(400, "Currency is missing from transaction details");

    // Find package
    const package = await Package.findOne({ productId: transaction.productId });
    if(!package) throw new ApiError(404, "Package not found");

    // Purchase quantity
    const purchaseQuantity = transaction.quantity || 1;
    const totalQuantity = package.quantity * purchaseQuantity;

    // Wallet field
    const walletField = package.type === "spreads" ? "wallet.spreads" : "wallet.regenerations";

    // Price (Apple returns milliunits)
    const price = (transaction.price / 1000).toFixed(3);

    // Pass to next controller
    request.payload = { userId, transaction, package, totalQuantity, walletField, price };
    return next();
});

// Apple pay verification
const applePayVerification = asyncHandler(async (request, response) => {
    // Get payload
    const { userId, transaction, package, totalQuantity, walletField, price } = request.payload;

    // Database transaction
    const dbSession = await startSession();
    try
    {
        await dbSession.withTransaction(async () => {
            // Save IAP transaction
            await IapTransaction.create([{
                userId,
                packageId: package._id,
                productId: transaction.productId,
                price: Types.Decimal128.fromString(price),
                currency: transaction.currency,
                paymentGateway: "Apple Pay",
                transactionKey: `Apple:${transaction.transactionId}`,
                environment: transaction.environment,
                apple: {
                    bundleId: transaction.bundleId,
                    transactionId: transaction.transactionId,
                    originalTransactionId: transaction.originalTransactionId
                },
                status: "paid"
            }], { session: dbSession });

            // Update wallet
            const walletUpdate = await User.updateOne(
                { _id: userId },
                { $inc: { [walletField]: totalQuantity } },
                { session: dbSession }
            );
            if(!walletUpdate.matchedCount) throw new ApiError(404, "User not found");

            // Save revenue
            await RevenueGeneration.create([{
                userId,
                packageId: package._id,
                revenue: Number(price),
                paymentGateway: "Apple Pay",
                transactionId: transaction.transactionId,
                status: "paid"
            }], { session: dbSession });
        });
    } 
    catch(error) 
    {
        if(error.code === 11000) throw new ApiError(409, "This transaction has already been processed");
        throw error;
    } 
    finally 
    {
        await dbSession.endSession();
    }

    // Payload
    const payload = {
        productId: transaction.productId,
        packageType: package.type,
        quantity: totalQuantity,
        price,
        currency: transaction.currency,
        environment: transaction.environment        
    };

    // Response
    return response.status(200).json(new ApiResponse(200, payload, "Purchase verified and wallet updated successfully"));
});

module.exports = { payForBook, payForRegeneration, validateApplePayVerification, applePayVerification };