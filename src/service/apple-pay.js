const { readFileSync } = require("fs");
const path = require("path");
const jwt = require("jsonwebtoken");

// Apple pay service
class ApplePay {
    // Get private key
    getPrivateKey(fileName) 
    {
        try
        {
            if(!fileName) throw new Error("File name is missing");

            // Read
            const privateKey = readFileSync(path.join(__dirname, `../certificates/apple/${fileName}`), "utf8");
            return privateKey;
        }
        catch(error)
        {
            console.log(`Failed to read file: ${error.message}`);
        }
    };

    // Generate apple app store connect jwt
    generateAppStoreConnectJWT(privateKey) 
    {
        try
        {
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
    }

    // Fetch in app products
    async fetchInAppProducts()
    {
        try
        {
            // Get private key
            const privateKey = this.getPrivateKey("AppStoreConnectPrivateKey.p8");
            if(!privateKey) throw new Error("Failed to read file");

            // Generate JWT
            const bearerToken = this.generateAppStoreConnectJWT(privateKey);
            if(!bearerToken) throw new Error("Bearer token is missing");

            // Fetch
            const response = await fetch(`https://api.appstoreconnect.apple.com/v1/apps/${process.env.APPLE_APP_ID}/inAppPurchasesV2`, {
                method: "GET",
                headers: {
                    Authorization: `Bearer ${bearerToken}`,
                    Accept: "application/json"
                }
            });
            return await response.json();
        }
        catch(error)
        {
            console.log(`Failed to fetch in-app products: ${error.message}`);
            throw error;
        }
    }
}

// Object
const applePay = new ApplePay();

module.exports = applePay;