const joi = require("joi");

// Update credits allowance validator
const updateCreditsAllowanceValidator = joi.object({
    enable: joi.boolean().default(true).label("Enable credits allowance"),
    credits: joi.when("enable", {
        is: true,
        then: joi.number().integer().required().positive().label("Credits"),
        otherwise: joi.number().integer().valid(0).default(0).label("Credits")
    }),
});

module.exports = { updateCreditsAllowanceValidator };