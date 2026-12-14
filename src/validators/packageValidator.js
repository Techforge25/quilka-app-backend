const joi = require("joi");

// Create package validator
const createPackageValidator = joi.object({
    name: joi.string().trim().required().min(3).max(200).label("Package name"),
    type: joi.string().trim().required().valid("spreads", "regenerations").label("Package type"),
    quantity: joi.number().integer().required().min(1).positive().label("Package quantity"),
    reviewNote: joi.string().trim().optional().allow(null, "").max(5000).label("Review note")
});

// Update credits allowance validator
const updateCreditsAllowanceValidator = joi.object({
    enable: joi.boolean().default(true).label("Enable credits allowance"),
    credits: joi.when("enable", {
        is: true,
        then: joi.number().integer().required().positive().label("Credits"),
        otherwise: joi.number().integer().valid(0).default(0).label("Credits")
    }),
});

module.exports = { createPackageValidator, updateCreditsAllowanceValidator };