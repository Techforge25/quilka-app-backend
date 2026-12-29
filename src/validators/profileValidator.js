const joi = require("joi");

// Patterns
const passowrdPattern = "^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[@$!%*?&^#()[\\]{}|\\\\<>+=._-])[A-Za-z\\d@$!%*?&^#()[\\]{}|\\\\<>+=._-]+$";
const fullNamePattern = /^[A-Za-z]+(?:[ '-][A-Za-z]+)*$/;

// Update info validator
const updateInfoValidator = joi.object({
    logo: joi.string().trim().uri().required().label("Logo"),
    fullName: joi.string().trim().min(2).max(60).pattern(fullNamePattern).required().label("Full name"),
});

// Update password validator
const updatePasswordValidator = joi.object({
    currentPassword: joi.string().required().label("Current password"),
    newPassword: joi.string().min(8).max(128).pattern(new RegExp(passowrdPattern)).required().messages({
        "string.pattern.base": "Password must contain at least one uppercase letter, one lowercase letter, one digit, and one special character.",
        "string.min": "Password must be at least 8 characters long."
    }).label("New password"),
    confirmPassword: joi.string().valid(joi.ref("newPassword")).required().label("Confirm Password")    
});

// Support email validator
const supportEmailValidator = joi.object({
    email: joi.string().trim().required().email().lowercase().label("Email"),
    subject: joi.string().trim().required().min(5).max(100).label("Subject"),
    category: joi.string().trim().required().min(5).max(100).label("Category"),
    body: joi.string().trim().required().min(50).max(5000).label("Body")
});

// Delete account validator
const deleteAccountValidator = joi.object({
    reason: joi.string().trim().required().min(3).max(2000).label("Reason")
});

module.exports = { updateInfoValidator, updatePasswordValidator, supportEmailValidator, deleteAccountValidator };