const ApiError = require("../../utils/ApiError");
const ApiResponse = require("../../utils/ApiResponse");
const asyncHandler = require("../../utils/asyncHandler");
const validatePayload = require("../../utils/validatePayload");
const { getCache, setCache, deleteCacheByPattern } = require("../../redis/redisHelpers");
const Package = require("../../models/packageModel");
const { emptyList } = require("../../constants");
const FreeCredit = require("../../models/freeCreditModel");
const { createPackageValidator, updateCreditsAllowanceValidator } = require("../../validators/packageValidator");
const { isValidObjectId } = require("mongoose");
const { fetchInAppProducts } = require("../../utils/fetchInAppProducts");

// Create package
const createPackage = asyncHandler(async (request, response) => {
    // Sanitize payload
    const { name, credits, price, description, extras } = validatePayload(createPackageValidator, request.body) || {};

    // Prevent packacge duplication
    const package = await Package.findOne({ name: { $regex: `^${name}$`, $options: "i" } }).select("_id").lean();
    if(package) throw new ApiError(400, "Package with this name already exists");

    // Prepare payload
    const payload = { name, credits, price, description, extras };

    // Create package
    Package.create(payload)
    .catch(error => console.log("Failed to create package:", error));

    // Delete cache
    deleteCacheByPattern(`packages*`)
    .catch(error => console.log("Failed to delete packages cache:", error));

    // Response
    return response.status(201).json(new ApiResponse(201, payload, "New package has been created"));
});

// Fetch packages
const fetchPackages = asyncHandler(async (request, response) => {
    const { page = 1, limit = 10 } = request.query;

    // Keys
    const packageKey = `packages:page:${page}:limit:${limit}`;
    const creditKey = `freeCredits`;

    // Get from cache
    let [packages, freeCredits] = await Promise.all([
        getCache(packageKey),
        getCache(creditKey)
    ]);

    if(!packages)
    {
        // Get from DB
        packages = await Package.aggregatePaginate([
            // Sort
            { $sort: { createdAt: 1 } },

            // Projection
            {
                $project: {
                    name: 1,
                    credits: 1,
                    price: 1,
                    description: 1,
                    extras: 1
                }
            },
        ], { page, limit });

        // Set in cache
        await setCache(packageKey, packages, 60 * 24 * 7);
    }

    if(!freeCredits)
    {
        freeCredits = await FreeCredit.findOne({}).select("credits enable").lean();
        await setCache(creditKey, freeCredits, 60 * 24 * 7);
    }
    if(!packages.totalDocs) return response.status(200).json(new ApiResponse(200, { ...emptyList, freeCredits }, "No packages found"));

    // Response
    return response.status(200).json(new ApiResponse(200, { ...packages, freeCredits }, "Packages have been fetched"));
});

// Fetch app store packages
const fetchAppStorePackages = asyncHandler(async (request, response) => {
    const packages = await fetchInAppProducts();

    // Response
    return response.status(200).json(new ApiResponse(200, packages, "App store packages have been fetched"));
});

// Update package
const updatePackage = asyncHandler(async (request, response) => {
    // Sanitize ID
    const { packageId } = request.params;
    if(!isValidObjectId(packageId)) throw new ApiError(400, "Invalid package ID");

    // Sanitize payload
    const { name, credits, price, description, extras } = validatePayload(createPackageValidator, request.body) || {};

    // Prevent packacge duplication
    const package = await Package.findOne({ name: { $regex: `^${name}$`, $options: "i" } }).select("_id").lean();
    if(package && String(package._id) !== String(packageId)) throw new ApiError(400, "Package with this name already exists");

    // Prepare payload
    const payload = { name, credits, price, description, extras };

    // Update package
    Package.findByIdAndUpdate(packageId, { $set: payload })
    .catch(error => console.log("Failed to update package:", error));

    // Delete cache
    deleteCacheByPattern(`packages*`)
    .catch(error => console.log("Failed to delete packages cache:", error));

    // Response
    return response.status(200).json(new ApiResponse(200, payload, "A package has been updated"));
});

// Update free credits allowance
const updateCreditsAllowance = asyncHandler(async (request, response) => {
    // Sanitize ID
    const { creditId } = request.params;
    if(!isValidObjectId(creditId)) throw new ApiError(400, "Invalid credit ID");

    // Sanitize payload
    const { enable, credits } = validatePayload(updateCreditsAllowanceValidator, request.body) || {};

    // Update free credits
    FreeCredit.findByIdAndUpdate(creditId, { enable, credits })
    .catch(error => console.log("Failed to update free credits:", error));

    // Delete cache
    deleteCacheByPattern(`freeCredits*`)
    .catch(error => console.log("Failed to delete free credits cache:", error));

    // Response
    return response.status(200).json(new ApiResponse(200, { enable, credits }, "Credits allowance has been updated"));
});

module.exports = { createPackage, fetchPackages, fetchAppStorePackages, updatePackage, updateCreditsAllowance };