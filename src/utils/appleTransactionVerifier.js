const fs = require("fs");
const path = require("path");
const { Environment, SignedDataVerifier } = require("@apple/app-store-server-library");

// Apple root certificates
const certificatePath = path.join(__dirname, "../certificates/apple");

// Read certificates
const appleRootCertificates = fs.readdirSync(certificatePath)
.filter(file => file.endsWith(".cer"))
.map(file => fs.readFileSync(path.join(certificatePath, file)));

// Verifiers
const sandboxVerifier = new SignedDataVerifier(appleRootCertificates, true, Environment.SANDBOX, process.env.APPLE_BUNDLE_ID);
const productionVerifier = new SignedDataVerifier(appleRootCertificates, true, Environment.PRODUCTION, process.env.APPLE_BUNDLE_ID, Number(process.env.APPLE_APP_ID));

// Verify transaction
const verifyAppleTransaction = async (signedTransaction) => {
    try 
    {
        return await sandboxVerifier.verifyAndDecodeTransaction(signedTransaction);
    } 
    catch(error) 
    {
        try 
        {
            return await productionVerifier.verifyAndDecodeTransaction(signedTransaction);
        } 
        catch(error) 
        {
            throw new Error("Apple transaction verification failed");
        }
    }
};

module.exports = { verifyAppleTransaction };