const { Router } = require("express");
const { adminAuthentication } = require("../../middlewares/adminAuth");
const { expressRateLimit } = require("../../middlewares/rateLimit");
const { fetchAppStorePackages, fetchCreditsAllowance, updateCreditsAllowance } = require("../../controllers/admin/packageController");

// Router instance
const packageRouter = Router();

// Inject middleware
packageRouter.use(adminAuthentication);

// Fetch app store packages
packageRouter.route("/appstore/products").get(fetchAppStorePackages);

// Fetch credits allowance (Free regenerations)
packageRouter.route("/credits").get(fetchCreditsAllowance);

// Update credits allowance (Free regenerations)
packageRouter.route("/credits/:creditId").patch(expressRateLimit({ maxRequests: 5, minutes: 1 }), updateCreditsAllowance);

module.exports = packageRouter;