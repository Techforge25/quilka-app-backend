const { readFileSync } = require("fs");
const path = require("path");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("crypto");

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
            console.log(`Failed to read apple certificate file: ${error.message}`);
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

    // Generate app store bearer token
    generateAppStoreBearerToken()
    {
        try
        {
            // Get private key
            const privateKey = this.getPrivateKey("AppStoreConnectPrivateKey.p8");
            if(!privateKey) throw new Error("Failed to read apple certificate file");

            // Generate JWT
            const bearerToken = this.generateAppStoreConnectJWT(privateKey);
            if(!bearerToken) throw new Error("Bearer token is missing");
            return bearerToken;
        }
        catch(error)
        {
            console.log(`Failed to generate app store bearer token: ${error.message}`);
            throw error;
        }
    }

    // Fetch in app products
    async fetchInAppProducts()
    {
        try
        {
            // Generate JWT
            const bearerToken = this.generateAppStoreBearerToken();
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

    // Create in app product
    async createInAppProduct(name, productId, reviewNote)
    {
        try
        {
            // Generate JWT
            const bearerToken = this.generateAppStoreBearerToken();
            if(!bearerToken) throw new Error("Bearer token is missing");

            // Create
            const response = await fetch("https://api.appstoreconnect.apple.com/v2/inAppPurchases", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${bearerToken}`,
                    Accept: "application/json",
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    data: {
                        type: "inAppPurchases",
                        attributes: {
                            name,
                            productId,
                            inAppPurchaseType: "CONSUMABLE",
                            reviewNote
                        },
                        relationships: {
                            app: {
                                data: {
                                    type: "apps",
                                    id: process.env.APPLE_APP_ID
                                }
                            }
                        }
                    }
                })
            });

            // Get response
            const data = await response.json();

            // Check
            if(!response.ok) throw new Error(JSON.stringify(data));
            return data;
        }
        catch(error)
        {
            console.log(`Failed to create in-app product: ${error.message}`);
            throw error;
        }
    }

    // Create in app product version
    async createInAppProductVersion(productResourceId)
    {
        try
        {
            // Generate JWT
            const bearerToken = this.generateAppStoreBearerToken();
            if(!bearerToken) throw new Error("Bearer token is missing");

            // Create
            const response = await fetch("https://api.appstoreconnect.apple.com/v1/inAppPurchaseVersions", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${bearerToken}`,
                    Accept: "application/json",
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    data: {
                        type: "inAppPurchaseVersions",
                        relationships: {
                            inAppPurchase: {
                                data: {
                                    type: "inAppPurchases",
                                    id: productResourceId
                                }
                            }
                        }
                    }
                })
            });

            // Get response
            const data = await response.json();

            // Check
            if(!response.ok) throw new Error(JSON.stringify(data));
            return data;
        }
        catch(error)
        {
            console.log(`Failed to create in-app product version: ${error.message}`);
            throw error;
        }
    }

    // Create in app product localization
    async createInAppProductLocalization(versionId, name, description, locale = "en-US")
    {
        try
        {
            // Generate JWT
            const bearerToken = this.generateAppStoreBearerToken();
            if(!bearerToken) throw new Error("Bearer token is missing");

            // Create
            const response = await fetch("https://api.appstoreconnect.apple.com/v2/inAppPurchaseLocalizations", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${bearerToken}`,
                    Accept: "application/json",
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    data: {
                        type: "inAppPurchaseLocalizations",
                        attributes: {
                            locale,
                            name,
                            description
                        },
                        relationships: {
                            version: {
                                data: {
                                    type: "inAppPurchaseVersions",
                                    id: versionId
                                }
                            }
                        }
                    }
                })
            });

            // Get response
            const data = await response.json();

            // Check
            if(!response.ok) throw new Error(JSON.stringify(data));
            return data;
        }
        catch(error)
        {
            console.log(`Failed to create in-app product localization: ${error.message}`);
            throw error;
        }
    }

    // Fetch in app product price points
    async fetchInAppProductPricePoints(productResourceId, territory = "USA")
    {
        try
        {
            // Generate JWT
            const bearerToken = this.generateAppStoreBearerToken();
            if(!bearerToken) throw new Error("Bearer token is missing");
            console.log(bearerToken);

            // Query parameters
            const params = new URLSearchParams({
                "filter[territory]": territory,
                include: "territory",
                limit: "100"
            });

            // Fetch
            const response = await fetch(`https://api.appstoreconnect.apple.com/v2/inAppPurchases/${productResourceId}/pricePoints?${params}`, {
                method: "GET",
                headers: {
                    Authorization: `Bearer ${bearerToken}`,
                    Accept: "application/json"
                }
            });
            const data = await response.json();

            // Check
            if(!response.ok) throw new Error(JSON.stringify(data));
            return data;
        }
        catch(error)
        {
            console.log(`Failed to fetch in-app product price points: ${error.message}`);
            throw error;
        }
    }

    // Create in app product price schedule
    async createInAppProductPriceSchedule(productResourceId, pricePointId)
    {
        try
        {
            // Generate JWT
            const bearerToken = this.generateAppStoreBearerToken();
            if(!bearerToken) throw new Error("Bearer token is missing");

            // Local ID
            const priceId = "${price1}";

            // Create
            const response = await fetch("https://api.appstoreconnect.apple.com/v1/inAppPurchasePriceSchedules", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${bearerToken}`,
                    Accept: "application/json",
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    data: {
                        type: "inAppPurchasePriceSchedules",
                        relationships: {
                            inAppPurchase: {
                                data: { type: "inAppPurchases", id: productResourceId }
                            },
                            baseTerritory: {
                                data: { type: "territories", id: "USA" }
                            },
                            manualPrices: {
                                data: [{ type: "inAppPurchasePrices", id: priceId }]
                            }
                        }
                    },
                    included: [
                        {
                            type: "inAppPurchasePrices",
                            id: priceId,
                            attributes: { startDate: null },
                            relationships: {
                                inAppPurchaseV2: {
                                    data: { type: "inAppPurchases", id: productResourceId }
                                },
                                inAppPurchasePricePoint: {
                                    data: { type: "inAppPurchasePricePoints", id: pricePointId }
                                }
                            }
                        }
                    ]
                })
            });
            const data = await response.json();

            // Check
            if(!response.ok) throw new Error(JSON.stringify(data));
            return data;
        }
        catch(error)
        {
            console.log(`Failed to create in-app product price schedule: ${error.message}`);
            throw error;
        }
    }
}

// Object
const applePay = new ApplePay();

module.exports = applePay;