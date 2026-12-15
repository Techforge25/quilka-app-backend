const { Schema, model } = require("mongoose");
const aggregatePaginate = require("mongoose-aggregate-paginate-v2");

// Schema
const revenueGenerationSchema = new Schema({
    // Reference
    userId: { type: Schema.Types.ObjectId, ref: "User", index: true, required: true },
    packageId: { type: Schema.Types.ObjectId, ref: "Package", required: true },

    // Payment info
    revenue: { type: Number, required: true },
    paymentGateway: { type: String, trim: true, enum: ["Apple Pay", "Google Pay"],  required: true },
    transactionId: { type: String, trim: true, required: true, unique: true },
    status: { type: String, trim: true, enum: ["pending", "paid", "failed", "refunded"], default: "pending" }
}, { timestamps: true });

// Add pagination plugin
revenueGenerationSchema.plugin(aggregatePaginate);

// Model
const RevenueGeneration = model("RevenueGeneration", revenueGenerationSchema);

module.exports = RevenueGeneration;