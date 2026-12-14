const { isLocal } = require("../constants");
const ApiError = require("../utils/ApiError");
const { MongooseError } = require("mongoose");
const { ApiError: GeminiApiError } = require("@google/genai");
const { MulterError } = require("multer");
const { ApplePayError } = require("../service/apple-pay");

const errorHandler = (error, request, response, next) => {
    // API Error
    if(error instanceof ApiError)
    {
        // Extract metadata
        const statusCode = error.statusCode;
        const message = error.message;
        const data = error.data;
        const success = error.success;
        const stack = isLocal ? error.stack || "No stack trace found" : undefined

        // Response
        return response.status(statusCode)
        .json({ statusCode, message, data, success, stack });
    }

    // Mongoose Error
    if(error instanceof MongooseError)
    {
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
            return response.status(503).json({ 
                statusCode: 503, 
                message: "Our service is currently under maintenance. Please try again later.",
                data: null,
                success: false
            });
        }
        else
        {
            // Fallback response for Gemini Error
            return response.status(code).json({ statusCode: code, message, data: null, status, success: false });            
        }
    }

    // Multer Error
    if(error instanceof MulterError)
    {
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
        const stack = isLocal ? error.stack || "No stack trace found" : undefined

        // Response
        return response.status(statusCode)
        .json({ statusCode, message, data, success, stack });
    }    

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