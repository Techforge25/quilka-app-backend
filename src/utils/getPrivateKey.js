const { readFileSync } = require("fs");
const path = require("path");

// Get private key
const getPrivateKey = (fileName) => {
    try
    {
        if(!fileName) throw new Error("File name is missing");

        // Read
        const privateKey = readFileSync(path.join(__dirname, `../certificates/apple/${fileName}`), "utf8");
        if(!privateKey) throw new Error("Failed to read file");
        return privateKey;
    }
    catch(error)
    {
        console.log(`Failed to read file: ${error.message}`);
    }
};

module.exports = { getPrivateKey };