const { Schema, model } = require("mongoose");
const aggregatePaginate = require("mongoose-aggregate-paginate-v2")

// Schema
const packageSchema = new Schema({
    // Metadata
    productId: { type: String, trim: true, required: true, unique: [true, `This package is already exists with same configuration`] }, // com.quilkastories.app.spreads.10
    name: { type: String, trim: true, required: true, unique: [true, "Package with this name already exists"] },

    // Type & quantity
    type: { type: String, trim: true, required: true, enum: ["spreads", "regenerations"] },
    quantity: { type: Number, required: true },
}, { timestamps: true });

// Add pagination plugin
packageSchema.plugin(aggregatePaginate);

// Model
const Package = model("Package", packageSchema);

module.exports = Package;