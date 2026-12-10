const ApiError = require("../../utils/ApiError");
const ApiResponse = require("../../utils/ApiResponse");
const asyncHandler = require("../../utils/asyncHandler");
const validatePayload = require("../../utils/validatePayload");
const { getCache, setCache, deleteCacheByPattern } = require("../../redis/redisHelpers");
const FreeCredit = require("../../models/freeCreditModel");
const { updateCreditsAllowanceValidator } = require("../../validators/packageValidator");
const { isValidObjectId } = require("mongoose");
const applePay = require("../../service/apple-pay");

// Fetch app store packages
const fetchAppStorePackages = asyncHandler(async (request, response) => {
    // Get from cache
    const key = `packages:apple-app-store:spreads`;
    let packages = await getCache(key);
    if(!packages)
    {
        // Get from app store connect
        packages = await applePay.fetchInAppProducts();
        if(!packages || !Array.isArray(packages.data)) throw new ApiError(400, "Packages not found");

        // Extract product IDs
        packages = packages.data.map(package => package.attributes?.productId);
        await setCache(key, packages, -1);
    }

    // Response
    return response.status(200).json(new ApiResponse(200, packages, "App store packages have been fetched"));
});

// Fetch free credit allowance (Free regenerations)
const fetchCreditsAllowance = asyncHandler(async (request, response) => {
    // Get from cache
    const key = `freeCredits`;
    let freeCredits = await getCache(key);
    if(!freeCredits)
    {
        // Get from DB
        freeCredits = await FreeCredit.findOne({}).select("credits enable").lean();
        if(!freeCredits) throw new ApiError(404, "Free regeneration credits allowance not found");
        await setCache(key, freeCredits, 60 * 24 * 7);
    }    

    // Response
    return response.status(200).json(new ApiResponse(200, { freeCredits }, "Free regenerations have been fetched"));
});

// Update free credits allowance (Free regenerations)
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

module.exports = { fetchAppStorePackages, fetchCreditsAllowance, updateCreditsAllowance };