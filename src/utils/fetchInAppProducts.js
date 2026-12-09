const { generateAppStoreConnectJWT } = require("./appleJwt");
const { getPrivateKey } = require("./getPrivateKey");

// Fetch in app products
const fetchInAppProducts = async () => {
    try
    {
        // Get private key
        const privateKey = getPrivateKey("AppStoreConnectPrivateKey.p8");

        // Generate JWT
        const bearerToken = generateAppStoreConnectJWT(privateKey);
        if(!bearerToken) throw new Error("Bearer token is missing");

        // Fetch
        const response = await fetch(`https://api.appstoreconnect.apple.com/v1/apps/${process.env.APPLE_APP_ID}/inAppPurchasesV2`, {
            method: "GET",
            headers: {
                Authorization: `Bearer ${bearerToken}`,
                Accept: "application/json"
            }
        });

        const result = await response.json();
        return result;
    }
    catch(error)
    {
        console.log(`Failed to fetch in-app products: ${error.message}`);
    }
};

module.exports = { fetchInAppProducts };