const joi = require("joi");
const { allowedIllustrationStyles, allowedBookSizes, allowedIllustrationSizes, 
allowedTextSizes, allowedSpreadSizes, allowedLanguages } = require("../constants");

// Review credits validator
const reviewCreditsValidator = joi.object({
    selectedSpreads: joi.number().integer().required().min(1).positive().label("Selected spreads")
});

// Create book validator
const createBookValidator = joi.object({
    // Book creation mode
    mode: joi.string().trim().required().valid("CUSTOM", "AI").label("Mode"),

    // Prompt key for AI mode
    prompt: joi.when("mode", {
        is: "AI",
        then: joi.string().trim().required().min(3).max(1000),
        otherwise: joi.forbidden()
    }).label("Prompt"),

    // Basic info
    title: joi.string().trim().min(3).max(60).required().label("Title"),
    authorName: joi.string().trim().min(3).max(20).required().label("Author name"),
    spreadsCount: joi.number().integer().positive().min(1).required().label("Spreads count"),

    // Metadata
    ageGroup: joi.string().trim().required().min(3).max(30).label("Age group"),
    bookSize: joi.string().trim().required().valid(...allowedBookSizes).label("Book size"),
    spreadSize: joi.string().trim().required().valid(...allowedSpreadSizes).label("Spread size"),
    textStyle: joi.string().trim().required().label("Text style"),
    illustrationStyle: joi.string().trim().required().valid(...allowedIllustrationStyles).label("Illustration Style"),
    language: joi.string().trim().required().valid(...allowedLanguages).label("Language"),

    // Spreads config
    spreads: joi.array().min(1).items(joi.object({
        mainLayoutName: joi.string().trim().required().min(3).max(50).label("Main layout name"),
        subLayoutDirection: joi.string().trim().required().min(3).max(50).label("Sub layout direction"),
        content: joi.string().trim().min(3).allow("", null).default(null).label("Spread content"),
        
        // Limit
        characterLimit: joi.number().integer().positive().min(50).required().label("Character limit"),
        illustrationLimit: joi.number().integer().positive().min(1).max(2).required().label("Illustration limit"),

        // Sizes
        illustrationSize: joi.object({
            size: joi.string().trim().required().label("Size"),
            aspectRatio: joi.string().trim().required().label("Aspect ratio")
        }).valid(...allowedIllustrationSizes).label("Illustration size"),
        textSize: joi.string().trim().required().valid(...allowedTextSizes).default("Small").label("Text size"),

        // Text color
        textColor: joi.when("mainLayoutName", {
            is: "Full Spread Adventure",
            then: joi.string().default("#000000"),
            otherwise: joi.string().default("#211827")
        }).label("Text color"),

        // Text bg color
        textBgColor: joi.when("mainLayoutName", {
            is: "Full Spread Adventure",
            then: joi.string().default("#FFFFFF70"),
            otherwise: joi.string().default("#FFF0F0")
        }).label("Text bg color")
    })).custom((value, helpers) => {
        const { spreadsCount } = helpers.state.ancestors[0];
        if(value.length !== spreadsCount) return helpers.error("any.invalid");
        return value;
    }).label("Spreads configuration")
});

// Upload manual front or cover image validator
const uploadManualFrontOrCoverImageValidator = joi.object({
    type: joi.string().trim().required().valid("front", "cover").label("Type"),
    url: joi.string().trim().required().uri().label("URL")
});

module.exports = { reviewCreditsValidator, createBookValidator, uploadManualFrontOrCoverImageValidator };