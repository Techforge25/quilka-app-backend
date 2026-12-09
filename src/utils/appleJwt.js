const jwt = require("jsonwebtoken");

// Generate apple app store connect jwt
const generateAppStoreConnectJWT = (privateKey) => {
    try
    {
        if(!privateKey) throw new Error("Private key is missing");

        // Sign bearer token
        const bearerToken = jwt.sign({}, privateKey, {
            algorithm: "ES256",
            keyid: process.env.APPLE_ASC_KEY_ID,
            issuer: process.env.APPLE_ASC_ISSUER_ID,
            audience: "appstoreconnect-v1",
            expiresIn: "15m"
        });
        return bearerToken;
    }
    catch(error)
    {
        console.log(`Failed to generate Apple App Store Connect JWT: ${error.message}`);
    }
};

module.exports = { generateAppStoreConnectJWT };