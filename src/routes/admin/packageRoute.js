const { Router } = require("express");
const { adminAuthentication } = require("../../middlewares/adminAuth");
const { expressRateLimit } = require("../../middlewares/rateLimit");
const { createPackage, createProductLocalization, generateAppStoreBearerToken, 
fetchAppStorePackages, fetchAppStorePricePoints, createAppStorePriceSchedule, 
createAppStoreProductAvailability, fetchAppStoreProductAvailability, fetchCreditsAllowance, 
updateCreditsAllowance } = require("../../controllers/admin/packageController");

// Router instance
const packageRouter = Router();

// Inject middleware
packageRouter.use(adminAuthentication);

// Create / Fetch in-app product
packageRouter.route("/appstore/products")
.post(expressRateLimit({ maxRequests: 3, minutes: 1 }), createPackage)
.get(fetchAppStorePackages);

// Create product localization
packageRouter.route("/appstore/products/localization")
.post(expressRateLimit({ maxRequests: 3, minutes: 1 }), createProductLocalization);

// Generate app-store connect bearer token
packageRouter.route("/appstore/products/bearerToken")
.post(expressRateLimit({ maxRequests: 3, minutes: 1 }), generateAppStoreBearerToken);

// Fetch price points
packageRouter.route("/appstore/products/:productResourceId/price-points")
.get(expressRateLimit({ maxRequests: 20, minutes: 1 }), fetchAppStorePricePoints);

// Create price schedule
packageRouter.route("/appstore/products/:productResourceId/price-schedule")
.post(expressRateLimit({ maxRequests: 3, minutes: 1 }), createAppStorePriceSchedule);

// Create / Fetch app store product availability
packageRouter.route("/appstore/products/:productResourceId/availability")
.post(expressRateLimit({ maxRequests: 3, minutes: 1 }), createAppStoreProductAvailability)
.get(expressRateLimit({ maxRequests: 20, minutes: 1 }), fetchAppStoreProductAvailability);

// Fetch credits allowance (Free regenerations)
packageRouter.route("/credits").get(fetchCreditsAllowance);

// Update credits allowance (Free regenerations)
packageRouter.route("/credits/:creditId").patch(expressRateLimit({ maxRequests: 5, minutes: 1 }), updateCreditsAllowance);

module.exports = packageRouter;