const ErrorMonitor = require("../models/errorMonitor");

// Error monitoring
const captureErrorInfo = async (statusCode = 500, message = "Something went wrong!", ip, device) => {
    try
    {
        await ErrorMonitor.create({ statusCode, message, ip, device });
        return;
    }
    catch(error)
    {
        console.log(`Failed to capture error in DB: ${error instanceof Error ? error.message : error}`);
        return;
    }
};

module.exports = { captureErrorInfo };