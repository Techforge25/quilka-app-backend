const { GoogleGenAI } = require("@google/genai");
const ApiError = require("../utils/ApiError");

// LLM Service
class LLMService
{
    // Construct properties
    GEMINI_API_KEY;
    ai;
    model;
    pricing;

    // Initialize constructor
    constructor()
    {
        // AI instance
        this.GEMINI_API_KEY = process.env.GEMINI_API_KEY;
        this.ai = new GoogleGenAI({ apiKey: this.GEMINI_API_KEY });

        // LLM Models
        this.model = {
            // For Text
            text: {
                "gemini-3.8-flash": "gemini-3.8-flash",
                "gemini-3.7-flash": "gemini-3.7-flash",
                "gemini-3.6-flash": "gemini-3.6-flash",
                "gemini-3.5-flash": "gemini-3.5-flash",
                "gemini-3.5-flash-lite": "gemini-3.5-flash-lite"
            },

            // For Image
            image: {
                "gemini-3-pro-image": "gemini-3-pro-image",
                "gemini-3.1-flash-image": "gemini-3.1-flash-image",
                "gemini-3.1-flash-lite-image": "gemini-3.1-flash-lite-image"                
            }
        };

        // Model pricing (Per 1 Million Tokens in USD)
        this.pricing = {
            // Text Generation
            text: {
                [this.model.text["gemini-3.8-flash"]]: { input: 0.75, output: 3.75 },
                [this.model.text["gemini-3.7-flash"]]: { input: 0.75, output: 3.75 },
                [this.model.text["gemini-3.6-flash"]]: { input: 0.75, output: 3.75 },
                [this.model.text["gemini-3.5-flash"]]: { input: 1.50, output: 9.00 },
                [this.model.text["gemini-3.5-flash-lite"]]: { input: 0.30, output: 2.50 },
            },

            // Image Generation
            image: {
                [this.model.image["gemini-3-pro-image"]]: { input: 2.00, output: 12.00, imageOutput: 120.00 },
                [this.model.image["gemini-3.1-flash-image"]]: { input: 0.50, output: 3.00, imageOutput: 60.00 },
                [this.model.image["gemini-3.1-flash-lite-image"]]: { input: 0.25, output: 1.50, imageOutput: 30.00 }
            }
        };
    }

    // Validate story prompt
    async validateStoryPrompt(dynamicPrompt, aiModel = this.model.text["gemini-3.5-flash-lite"])
    {
        try
        {
            const validationResponse = await this.ai.models.generateContent({
                contents: dynamicPrompt,
                model: aiModel,
                config: {
                    responseMimeType: "application/json",
                    temperature: 0
                }
            });

            // Extract validation result
            const aiContent = validationResponse.text;
            if(!aiContent) throw new ApiError(500, "Failed to validate story prompt");

            // Parse JSON response
            const validation = JSON.parse(aiContent);

            // Validate response
            if(typeof validation.isValid !== "boolean") throw new ApiError(500, "Invalid story prompt validation response");
            return validation;
        }
        catch(error)
        {
            throw error;
        }
    }

    // Generate / Regenerate story text
    async generateStoryText(dynamicPrompt, aiModel = this.model.text["gemini-3.5-flash"])
    {
        try
        {
            const storyResponse = await this.ai.models.generateContent({ contents: dynamicPrompt, model: aiModel });
            if(!storyResponse) throw new ApiError(500, "Failed to generate story text! Please provide appropriate prompt");

            // Extract story text
            const aiContent = storyResponse.text;
            if(!aiContent)
            {
                const { blockReason } = storyResponse.promptFeedback;
                throw new ApiError(400, `LLM failed to generate story text. Block reason: ${blockReason}`);
            }

            // Extract token counts
            const { promptTokenCount, candidatesTokenCount, thoughtsTokenCount, totalTokenCount } = storyResponse.usageMetadata;
            return { aiContent, promptTokenCount, candidatesTokenCount, thoughtsTokenCount, totalTokenCount };       
        }
        catch(error)
        {
            throw error;
        }
    }

    // Generate illustration (With Retry Mechanism)
    async generateIllustration(aiModel = this.model.image["gemini-3.1-flash-image"], contents, retries = 3)
    {
        try
        {
            // Retry mechanism
            let attempts = 0;
            let illustrationResponse = null;
            let imageBuffer = null;
            for(let i = 1; i <= retries; i++)
            {
                illustrationResponse = await this.ai.models.generateContent({
                    model: aiModel,
                    contents,
                    config: {
                        responseModalities: ["IMAGE"], 
                        thinkingConfig: { thinkingLevel: "High", includeThoughts: true }
                    }
                });

                if(!illustrationResponse)
                {
                    attempts = i;
                    if(attempts <= retries) continue;
                    throw new ApiError(500, `Failed to generate illustration. Please try again. Retries:(${retries})`);
                }
                
                // Find generated image
                const imagePart = illustrationResponse.candidates?.[0]?.content?.parts?.find((part) => part.inlineData);
                if(!imagePart?.inlineData?.data)
                {
                    attempts = i;
                    if(attempts <= retries) continue;
                    throw new ApiError(500, `We couldn't generate the illustration. Please try again. Retries:(${retries})`);
                }

                // Download base64 image
                imageBuffer = Buffer.from(imagePart.inlineData.data, "base64");
                if(!imageBuffer)
                {
                    attempts = i;
                    if(attempts <= retries) continue;
                    throw new ApiError(500, `Failed to download base64 image. Please try again. Retries:(${retries})`);
                }
                break;
            }

            // Extract usage metadata
            const usageMetadata = illustrationResponse.usageMetadata;

            // Validate
            if(!usageMetadata) throw new ApiError(500, "Unable to process illustration details. Please try again later.");
            if(!imageBuffer) throw new ApiError(500, "Unable to process the generated illustration. Please try again later.");
            return { imageBuffer, usageMetadata };
        }
        catch(error)
        {
            console.log(`Failed to generate illustration:`, error instanceof Error ? error.message : error);
            throw error;
        }
    }

    // Generate / Regenerate story illustration
    async generateStoryIllustration(dynamicPrompt, aiModel = this.model.image["gemini-3.1-flash-image"], previousReferenceImagesURLs = [], userProvidedReference = null)
    { 
        try
        {
            // Initialize contents with text
            const contents = [{ text: dynamicPrompt }];

            // Add user provided reference image url if provided
            if(userProvidedReference)
            {
                contents.push({ fileData: { mimeType: "image/jpg", fileUri: userProvidedReference } });
            }
            else
            {
                if(previousReferenceImagesURLs.length)
                {
                    for(const previousReferenceImageUrl of previousReferenceImagesURLs)
                    {
                        // Append reference image url
                        contents.push({ fileData: { mimeType: "image/jpg", fileUri: previousReferenceImageUrl } });
                    }
                }
            }

            // Generate illustration
            const { imageBuffer, usageMetadata } = await this.generateIllustration(aiModel, contents);

            // Extract token counts
            const { promptTokenCount, candidatesTokenCount, thoughtsTokenCount, totalTokenCount, candidatesTokensDetails } = usageMetadata;
            return { imageBuffer, promptTokenCount, candidatesTokenCount, thoughtsTokenCount, totalTokenCount, candidatesTokensDetails };
        }
        catch(error)
        {
            throw error;
        }
    }

    // Generate / Regenerate front and cover images
    async generateFrontAndCoverImages(frontPrompt, coverPrompt, aiModel = this.model.image["gemini-3.1-flash-image"], referenceImagesURLs = [])
    {
        try
        {
            // Initialize front and cover contents with text
            const frontImageContents = [{ text: frontPrompt }];
            const coverImageContents = [{ text: coverPrompt }];
            if(referenceImagesURLs.length)
            {
                for(const referenceImageURL of referenceImagesURLs)
                {
                    // Append image references
                    frontImageContents.push({ fileData: { mimeType: "image/jpg", fileUri: referenceImageURL } });
                    coverImageContents.push({ fileData: { mimeType: "image/jpg", fileUri: referenceImageURL } });
                }
            }

            // Generate parallel
            const [frontResponse, coverResponse] = await Promise.all([
                this.generateIllustration(aiModel, frontImageContents),
                this.generateIllustration(aiModel, coverImageContents)
            ]);

            const { imageBuffer: frontImageBuffer, usageMetadata: frontUsageMetadata } = frontResponse;
            const { imageBuffer: coverImageBuffer, usageMetadata: coverUsageMetadata } = coverResponse;

            // Extract Front Tokens
            const { 
                promptTokenCount: frontPromptTokenCount,
                candidatesTokenCount: frontCandidatesTokenCount,
                thoughtsTokenCount: frontThoughtsTokenCount,
                totalTokenCount: frontTotalTokenCount,
                candidatesTokensDetails: frontCandidatesTokensDetails
            } = frontUsageMetadata;

            // Extract Cover Tokens
            const { 
                promptTokenCount: coverPromptTokenCount,
                candidatesTokenCount: coverCandidatesTokenCount,
                thoughtsTokenCount: coverThoughtsTokenCount,
                totalTokenCount: coverTotalTokenCount,
                candidatesTokensDetails: coverCandidatesTokensDetails
            } = coverUsageMetadata;

            return {
                frontImageBuffer, 
                coverImageBuffer, 
                promptTokenCount: frontPromptTokenCount + coverPromptTokenCount,
                candidatesTokenCount: frontCandidatesTokenCount + coverCandidatesTokenCount,
                thoughtsTokenCount: frontThoughtsTokenCount + coverThoughtsTokenCount,
                totalTokenCount: frontTotalTokenCount + coverTotalTokenCount,
                frontCandidatesTokensDetails,
                coverCandidatesTokensDetails
            };
        }
        catch(error)
        {
            throw error;
        }
    }

    // Generate / Regenerate front or cover image with custom prompt
    async generateFrontOrCoverImageWithCustomPrompt(dynamicPrompt, aiModel = this.model.image["gemini-3.1-flash-image"], previousReferenceImagesURLs = [], userProvidedReference = null)
    {
        try
        {
            // Initialize contents
            const contents = [{ text: dynamicPrompt }];

            // Add user provided reference image if provided
            if(userProvidedReference)
            {
                contents.push({ fileData: { mimeType: "image/jpg", fileUri: userProvidedReference } });
            }
            else
            {
                for(const previousReferenceImageURL of previousReferenceImagesURLs)
                {
                    // Append previous images
                    contents.push({ fileData: { mimeType: "image/jpg", fileUri: previousReferenceImageURL } });
                }
            }

            // Generate illustration
            const { imageBuffer, usageMetadata } = await this.generateIllustration(aiModel, contents);

            // Extract token counts
            const { promptTokenCount, candidatesTokenCount, thoughtsTokenCount, totalTokenCount, candidatesTokensDetails } = usageMetadata;
            return { imageBuffer, promptTokenCount, candidatesTokenCount, thoughtsTokenCount, totalTokenCount, candidatesTokensDetails };            
        }
        catch(error)
        {
            throw error;
        }        
    }
}

// Object
const llm = new LLMService();

module.exports = llm;