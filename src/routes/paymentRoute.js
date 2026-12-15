const { Router } = require("express");
const { authentication } = require("../middlewares/auth");
const { payForBook, payForRegeneration, validateApplePayVerification, applePayVerification } = require("../controllers/paymentController");

// Router instance
const paymentRouter = Router();

// Pay for book
paymentRouter.route("/book/:bookId").post(authentication, payForBook);

// Pay for regenerations
paymentRouter.route("/book/:bookId/regeneration").post(authentication, payForRegeneration);

// Apple pay verification
paymentRouter.route("/apple/verify").post(authentication, validateApplePayVerification, applePayVerification);

module.exports = paymentRouter;