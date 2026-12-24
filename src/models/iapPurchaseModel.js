const { Schema, model } = require("mongoose");
const aggregatePaginate = require("mongoose-aggregate-paginate-v2");

// Apple transaction info
const appleTransactionSchema = new Schema({
    bundleId: { type: String, trim: true },
    transactionId: { type: String, trim: true },
    originalTransactionId: { type: String, trim: true }
}, { _id: false });

// Google transaction info
const googleTransactionSchema = new Schema({
    packageName: { type: String, trim: true },
    orderId: { type: String, trim: true },
    purchaseToken: { type: String, trim: true }
}, { _id: false });

// Schema
const iapTransactionSchema = new Schema({
    // References
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    packageId: { type: Schema.Types.ObjectId, ref: "Package", required: true },

    // App-store Product ID 
    productId: { type: String, trim: true, required: true },

    // Price info
    price: { type: Schema.Types.Decimal128 },
    currency: { type: String, trim: true },

    // Payment info
    paymentGateway: { type: String, trim: true, enum: ["Apple Pay", "Google Pay"],  required: true },
    transactionKey: { type: String, trim: true, required: true, unique: true },
    environment: { type: String, trim: true, required: true, enum: ["Sandbox", "Production", "Test"] },

    // Platform-specific info
    apple: { type: appleTransactionSchema },
    google: { type: googleTransactionSchema },

    // Status
    status: { type: String, trim: true, enum: ["pending", "paid", "failed", "refunded"], default: "pending" }
}, { timestamps: true });

// Add pagination plugin
iapTransactionSchema.plugin(aggregatePaginate);

// Model
const IapTransaction = model("IapTransaction", iapTransactionSchema);

module.exports = IapTransaction;