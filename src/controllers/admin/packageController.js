const ApiError = require("../../utils/ApiError");
const ApiResponse = require("../../utils/ApiResponse");
const asyncHandler = require("../../utils/asyncHandler");
const validatePayload = require("../../utils/validatePayload");
const { getCache, setCache, deleteCacheByPattern } = require("../../redis/redisHelpers");
const FreeCredit = require("../../models/freeCreditModel");
const { createPackageValidator, updateCreditsAllowanceValidator } = require("../../validators/packageValidator");
const { isValidObjectId } = require("mongoose");
const { applePay } = require("../../service/apple-pay");
const Package = require("../../models/packageModel");

// Create package
const createPackage = asyncHandler(async (request, response) => {
    // Get payload
    const { name, type, quantity, reviewNote } = validatePayload(createPackageValidator, request.body) || {};

    // Prepare dynamic Product ID
    const productId = `com.quilkastories.app.${type}.${quantity}`;

    // Save in db
    const package = await Package.create({ productId, name, type, quantity });
    if(!package) throw new ApiError(500, "Failed to save package in DB");

    // Create in app-store
    const packageData = await applePay.createInAppProduct(name, productId, reviewNote);
    await deleteCacheByPattern(`packages:apple-app-store*`);

    // Response
    return response.status(201).json(new ApiResponse(201, packageData, "Package has been created"));
});

// Create product localization
const createProductLocalization = asyncHandler(async (request, response) => {
    // Get payload
    const { productResourceId, name, description, locale } = request.body;

    // Create version
    const version = await applePay.createInAppProductVersion(productResourceId);

    // Create localization
    const localization = await applePay.createInAppProductLocalization(version.data.id, name, description, locale);

    // Response
    return response.status(201).json(new ApiResponse(201, localization, "Package localization has been created"));
});

// Generate app store bearer token
const generateAppStoreBearerToken = asyncHandler(async (request, response) => {
    // Get from cache
    const key = `packages:apple-app-store:bearerToken`;
    let bearerToken = await getCache(key);
    if(!bearerToken)
    {
        // Get from app store connect API
        bearerToken = applePay.generateAppStoreBearerToken();
        if(!bearerToken) throw new ApiError(500, "Failed to generate app store bearer token");
        await setCache(key, bearerToken, 5);
    }

    // Response
    return response.status(201).json(new ApiResponse(201, bearerToken, "App store bearer token has been created"));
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
        packages = packages.data.map(package => ({ 
            productId: package.attributes?.productId, 
            productResourceId: package.id 
        }));
        await setCache(key, packages, -1);
    }

    // Response
    return response.status(200).json(new ApiResponse(200, packages, "App store packages have been fetched"));
});

// Fetch price points
const fetchAppStorePricePoints = asyncHandler(async (request, response) => {
    const { productResourceId } = request.params;

    // Get from cache
    const key = `packages:apple-app-store:price-points:${productResourceId}`;
    let pricePoints = await getCache(key);
    if(!pricePoints)
    {
        // Get from app store connect
        pricePoints = await applePay.fetchInAppProductPricePoints(productResourceId, "USA");
        if(!pricePoints) throw new ApiError(404, "Price points not found");

        // Get price points
        pricePoints = pricePoints.data.map((item) => ({
            id: item.id,
            customerPrice: item.attributes.customerPrice,
            proceeds: item.attributes.proceeds
        }));
        await setCache(key, pricePoints, -1);
    }

    // Response
    return response.status(200).json(new ApiResponse(200, pricePoints, "App store price points have been fetched"));
});

// Create price schedule
const createAppStorePriceSchedule = asyncHandler(async (request, response) => {
    const { productResourceId } = request.params;
    const { pricePointId } = request.body;

    // Validate
    if(!pricePointId) throw new ApiError(400, "Price point ID is required");

    // Get from cache
    const key = `packages:apple-app-store:price-points:${productResourceId}`;
    let pricePoints = await getCache(key);
    if(!pricePoints)
    {
        // Get from app store connect
        pricePoints = await applePay.fetchInAppProductPricePoints(productResourceId, "USA");
        if(!pricePoints) throw new ApiError(404, "Price points not found");

        // Get price points
        pricePoints = pricePoints.data.map((item) => ({
            id: item.id,
            customerPrice: item.attributes.customerPrice,
            proceeds: item.attributes.proceeds
        }));
        await setCache(key, pricePoints, -1);
    }

    // Verify price point
    const isValidPricePoint = pricePoints.some((item) => item.id === pricePointId);
    if(!isValidPricePoint) throw new ApiError(400, "Invalid price point");

    // Create price schedule
    const priceSchedule = await applePay.createInAppProductPriceSchedule(productResourceId, pricePointId);

    // Response
    return response.status(201).json(new ApiResponse(201, priceSchedule, "App store price schedule has been created"));
});

// Create app store product availability
const createAppStoreProductAvailability = asyncHandler(async (request, response) => {
    const { productResourceId } = request.params;

    // Create availability
    const availability = await applePay.createInAppProductAvailability(productResourceId);

    // Response
    return response.status(201).json(new ApiResponse(201, availability, "App store product availability has been created"));
});

// Fetch app store product availability
const fetchAppStoreProductAvailability = asyncHandler(async (request, response) => {
    const { productResourceId } = request.params;

    // Get from cache
    const key = `packages:apple-app-store:product:${productResourceId}:availability`;
    let availability = await getCache(key);
    if(!availability)
    {
        // Get from app store connect API
        availability = await applePay.fetchInAppProductAvailability(productResourceId);
        if(!availability) throw new ApiError(404, `Product availability not found for Product Resource ID: ${productResourceId}`);
        await setCache(key, availability, -1);
    }

    // Response
    return response.status(200).json(new ApiResponse(200, availability, "App store product availability has been fetched"));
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

module.exports = { createPackage, createProductLocalization, generateAppStoreBearerToken, 
fetchAppStorePackages, fetchAppStorePricePoints, createAppStorePriceSchedule, 
createAppStoreProductAvailability, fetchAppStoreProductAvailability, fetchCreditsAllowance, 
updateCreditsAllowance };