const { isLocal } = require("../constants");
const ApiError = require("../utils/ApiError");
const { MongooseError } = require("mongoose");
const { ApiError: GeminiApiError } = require("@google/genai");
const { MulterError } = require("multer");
const { ApplePayError } = require("../service/apple-pay");
const { captureErrorInfo } = require("../utils/errorMonitoring");
const DeviceDetector = require('node-device-detector').default;

// Detector instance
const deviceDetector = new DeviceDetector();

const errorHandler = async (error, request, response, next) => {
    // Get request metadata
    const ip = request.headers['x-forwarded-for'] || request.ip;
    const userAgent = request.headers['user-agent'] || "";
    const detect = deviceDetector.detect(userAgent);

    // Capture device details
    const device = `OS: ${detect.os}. Client: ${detect.client}. Device: ${detect.device}.`;

    // API Error
    if(error instanceof ApiError)
    {
        // Extract metadata
        const statusCode = error.statusCode;
        const message = error.message;
        const data = error.data;
        const success = error.success;
        const stack = isLocal ? error.stack || "No stack trace found" : undefined;

        // Capture error
        await captureErrorInfo(statusCode, message, ip, device);

        // Response
        return response.status(statusCode)
        .json({ statusCode, message, data, success, stack });
    }

    // Mongoose Error
    if(error instanceof MongooseError)
    {
        // Capture error
        await captureErrorInfo(400, error.message, ip, device);

        return response.status(400).json({ 
            statusCode: 400, 
            message: error.message, 
            data: null, 
            success: false, 
            stack: isLocal ? error.stack || "No stack trace found" : undefined
        });        
    }

    // Gemini Error
    if(error instanceof GeminiApiError)
    {
        // Parse error object
        const genAIError = JSON.parse(error.message);
        const { code, message, status } = genAIError.error || {};

        // Hide billing error explicitly
        if(code === 402)
        {
            // Capture error
            await captureErrorInfo(503, message, ip, device);

            return response.status(503).json({ 
                statusCode: 503, 
                message: "Our service is currently under maintenance. Please try again later.",
                data: null,
                success: false
            });
        }
        else
        {
            // Capture error
            await captureErrorInfo(code, message, ip, device);

            // Fallback response for Gemini Error
            return response.status(code).json({ statusCode: code, data: null, message, status, success: false });            
        }
    }

    // Multer Error
    if(error instanceof MulterError)
    {
        // Capture error
        await captureErrorInfo(400, error.message, ip, device);

        return response.status(400).json({ 
            statusCode: 400, 
            message: error.message, 
            data: null, 
            success: false, 
            stack: isLocal ? error.stack || "No stack trace found" : undefined
        });         
    }

    // Apple Pay Error
    if(error instanceof ApplePayError)
    {
        // Extract metadata
        const statusCode = error.statusCode;
        const message = error.message;
        const data = error.data;
        const success = error.success;
        const stack = isLocal ? error.stack || "No stack trace found" : undefined;

        // Capture error
        await captureErrorInfo(statusCode, message, ip, device);

        // Response
        return response.status(statusCode)
        .json({ statusCode, message, data, success, stack });
    }

    // Capture error
    await captureErrorInfo(500, error.message || "Something went wrong!", ip, device);

    // Fallback response for unexpected errors
    return response.status(500).json({ 
        statusCode: 500, 
        message: error.message || "Something went wrong!",
        data: error.data || null,
        success: false,
        stack: isLocal ? error.stack || "No stack trace found" : undefined
    });
};

module.exports = errorHandler;