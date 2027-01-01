const asyncHandler = require("../utils/asyncHandler");
const ApiResponse = require("../utils/ApiResponse");
const Package = require("../models/packageModel");
const { emptyList } = require("../constants");
const { getCache, setCache } = require("../redis/redisHelpers");
const { applePay } = require("../service/apple-pay");
const ApiError = require("../utils/ApiError");
const FreeCredit = require("../models/freeCreditModel");

// Fetch packages
const fetchPackages = asyncHandler(async (request, response) => {
    const { page = 1, limit = 10, type = "spreads" } = request.query;
    if(!["spreads", "regenerations"].includes(type)) throw new ApiError(400, "Invalid package type. Allowed types are `spreads`, `regenerations`");

    // Get from cache
    const key = `packages:page:${page}:limit:${limit}:type:${type}`;
    let packages = await getCache(key);
    if(!packages)
    {
        // Get from DB
        packages = await Package.aggregatePaginate([
            // Match
            { $match: { type } },
            // Sort
            { $sort: { createdAt: 1 } },

            // Projection
            {
                $project: {
                    name: 1,
                    type: 1,
                    quantity: 1,
                    productId: 1,
                    credits: 1,
                    price: 1,
                    description: 1,
                    extras: 1
                }
            },
        ], { page, limit });

        // Set in cache
        await setCache(key, packages, 60 * 24 * 7);
    }
    if(!packages.totalDocs) return response.status(200).json(new ApiResponse(200, emptyList, "No packages found"));

    // Response
    return response.status(200).json(new ApiResponse(200, packages, "Packages have been fetched"));
});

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
    return response.status(200)
    .json(new ApiResponse(200, { freeCredits: freeCredits.enable ? freeCredits.credits : 0 }, "Free regenerations have been fetched"));
});

module.exports = { fetchPackages, fetchAppStorePackages, fetchCreditsAllowance };