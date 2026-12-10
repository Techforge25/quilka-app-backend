const { Router } = require("express");
const { adminAuthentication } = require("../../middlewares/adminAuth");
const { expressRateLimit } = require("../../middlewares/rateLimit");
const { createPackage, createProductLocalization, fetchAppStorePackages, fetchCreditsAllowance, 
updateCreditsAllowance } = require("../../controllers/admin/packageController");

// Router instance
const packageRouter = Router();

// Inject middleware
// packageRouter.use(adminAuthentication);

// Create / Fetch in-app product
packageRouter.route("/appstore/products")
.post(expressRateLimit({ maxRequests: 3, minutes: 1 }), createPackage)
.get(fetchAppStorePackages);

// Create product localization
packageRouter.route("/appstore/products/localization")
.post(expressRateLimit({ maxRequests: 3, minutes: 1 }), createProductLocalization);

// Fetch credits allowance (Free regenerations)
packageRouter.route("/credits").get(fetchCreditsAllowance);

// Update credits allowance (Free regenerations)
packageRouter.route("/credits/:creditId").patch(expressRateLimit({ maxRequests: 5, minutes: 1 }), updateCreditsAllowance);

module.exports = packageRouter;