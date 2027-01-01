const { Router } = require("express");
const { authentication } = require("../middlewares/auth");
const { fetchPackages, fetchAppStorePackages, fetchCreditsAllowance } = require("../controllers/packageController");

// Router instance
const packageRouter = Router();

// Fetch packages
packageRouter.route("/").get(authentication, fetchPackages);

// Fetch app-store packages
packageRouter.route("/appstore/products").get(authentication, fetchAppStorePackages);

// Fetch credits allowance (Free regenerations)
packageRouter.route("/credits").get(fetchCreditsAllowance);

module.exports = packageRouter;