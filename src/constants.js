// Port and environment configuration
const port = process.env.PORT || 8000;
const isProduction = process.env.NODE_ENV === "production";
const isStaging = process.env.NODE_ENV === "staging";
const isLocal = process.env.NODE_ENV === "local";

// Super admin unique ID
const superAdminId = String(process.env.SUPER_ADMIN_ID);

// Dynamic frontend URLs based on node environment
const environment = {
    production: { adminFrontendURL: "https://quilka-admin-staging.vercel.app" },
    staging: { adminFrontendURL: "https://quilka-admin-staging.vercel.app" },
    local: { adminFrontendURL: "http://localhost:3000" }
};
const adminFrontendURL = environment[process.env.NODE_ENV].adminFrontendURL;

// Website URL
const websiteURL = "https://quilkastories.com";

// Cors options
const corsOptions = {
    origin: [adminFrontendURL, "http://localhost:3000"],
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"]
};

// Cookie options
const cookieOptions = {
    httpOnly: true,
    secure: isLocal ? false : true,
    signed: true,
    maxAge: 1000 * 60 * 60 * 24 * 90,
    sameSite: isLocal ? "lax" : "none",
    path: "/"
};

// Empty list
const emptyList = { 
    docs: [], 
    totalPages: 0, 
    totalDocs: 0, 
    limit: 0, 
    page: 0, 
    pagingCounter: 0, 
    hasPrevPage: false, 
    hasNextPage: false, 
    prevPage: null, 
    nextPage: null 
};

// Allowed book sizes
const allowedBookSizes = [
    "Large Square 8.5in x 8.5in", 
    "Square 8in x 8in", 
    "Portrait 8in x 10in", 
    "Large Portrait 8.5in x 11in", 
    "Compact Portrait 7in x 10in", 
    "Landscape 10in x 8in"
];

// Allowed illustration styles
const allowedIllustrationStyles = [
    "Watercolor", 
    "Soft Storybook", 
    "Cartoon", 
    "3D Animated", 
    "Whimiscal"
];

// Allowed illustration sizes
// const allowedIllustrationSizes = [
//     { size: '185 x 370', aspectRatio: "1:1" },
//     { size: '185 x 462', aspectRatio: "4:5" },
//     { size: '185 x 478', aspectRatio: "3:4" },
//     { size: '185 x 528', aspectRatio: "7:10" },

//     { size: '185 x 296', aspectRatio: "5:4" },
//     { size: '370 x 370', aspectRatio: "1:1" },
//     { size: '370 x 462', aspectRatio: "4:5" },
//     { size: '370 x 478', aspectRatio: "3:4" },

//     { size: '370 x 528', aspectRatio: "7:10" },
//     { size: '370 x 296', aspectRatio: "5:4" },
//     { size: '370 x 148', aspectRatio: "1:1" },
//     { size: '370 x 184', aspectRatio: "4:5" },

//     { size: '370 x 191', aspectRatio: "3:4" },
//     { size: '370 x 211', aspectRatio: "7:10" },
//     { size: '370 x 118', aspectRatio: "5:4" },
//     { size: '185 x 259', aspectRatio: "1:1" },
    
//     { size: '185 x 323', aspectRatio: "4:5" },
//     { size: '185 x 334', aspectRatio: "3:4" },
//     { size: '185 x 369', aspectRatio: "7:10" },
//     { size: '185 x 207', aspectRatio: "5:4" }
// ];
const allowedIllustrationSizes = [
    // Classic Story Book / cover (half width, same height)
    { size: '185 x 370', aspectRatio: "1:2" },     // Large Square / Square
    { size: '185 x 462', aspectRatio: "2:5" },     // Portrait
    { size: '185 x 478', aspectRatio: "0.39:1" },  // Large Portrait
    { size: '185 x 528', aspectRatio: "0.35:1" },  // Compact Portrait
    { size: '185 x 296', aspectRatio: "5:8" },     // Landscape

    // Full Spread Adventure (full spread)
    { size: '370 x 370', aspectRatio: "1:1" },     // Large Square / Square
    { size: '370 x 462', aspectRatio: "4:5" },     // Portrait
    { size: '370 x 478', aspectRatio: "3:4" },     // Large Portrait (approx)
    { size: '370 x 528', aspectRatio: "7:10" },    // Compact Portrait
    { size: '370 x 296', aspectRatio: "5:4" },     // Landscape

    // Two Connected Scenes (top half, 50% image / 50% text) — NEW correct sizes
    { size: '370 x 185', aspectRatio: "2:1" },     // Large Square / Square
    { size: '370 x 231', aspectRatio: "1.60:1" },  // Portrait
    { size: '370 x 239', aspectRatio: "1.55:1" },  // Large Portrait
    { size: '370 x 264', aspectRatio: "1.40:1" },  // Compact Portrait
    { size: '370 x 148', aspectRatio: "2.5:1" },   // Landscape
];

// Allowed text sizes
const allowedTextSizes = [
    "Small",
    "Medium",
    "Large"
];

// Allowed spread sizes
const allowedSpreadSizes = [
    "370 x 370",
    "370 x 462",
    "370 x 478",
    "370 x 528",
    "370 x 296"
];

// Allowed languages
const allowedLanguages = ["English", "Arabic", "Spanish", "Hindi", "Afrikaans"];

// Allowed token consumption types
const allowedTokenConsumptionTypes = [
    "TEXT GENERATION", 
    "ILLUSTRATION GENERATION", 
    "FRONT IMAGE GENERATION", 
    "COVER IMAGE GENERATION", 
    "FRONT & COVER IMAGES GENERATION"
];

// Consumption types enum
const consumptionType = {
    text: allowedTokenConsumptionTypes[0],
    illustration: allowedTokenConsumptionTypes[1],
    front: allowedTokenConsumptionTypes[2],
    cover: allowedTokenConsumptionTypes[3],
    frontAndCover: allowedTokenConsumptionTypes[4]
}

// Token states
const tokenState = {
    expired: "EXPIRED",
    invalid: "INVALID",
    missing: "MISSING",
    unknown: "UNKNOWN"
};

// Token types
const tokenTypes = ["access", "refresh"];

module.exports = {
    port,
    isProduction,
    isStaging,
    isLocal,
    environment,
    adminFrontendURL,
    websiteURL,
    superAdminId,
    corsOptions,
    cookieOptions,
    emptyList,
    allowedBookSizes,
    allowedIllustrationStyles,
    allowedIllustrationSizes,
    allowedTextSizes,
    allowedSpreadSizes,
    allowedLanguages,
    allowedTokenConsumptionTypes,
    consumptionType,
    tokenState,
    tokenTypes
};