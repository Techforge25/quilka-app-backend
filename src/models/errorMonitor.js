const { Schema, model } = require("mongoose");
const aggregatePaginate = require("mongoose-aggregate-paginate-v2");

// Schema
const errorMonitorSchema = new Schema({
    statusCode: { type: Number, default: 500 },
    message: { type: String, trim: true, default: "Something went wrong!" },
    ip: { type: String, trim: true, default: null },
    device: { type: String, trim: true, default: null }
}, { timestamps: true });

// Add pagination plugin
errorMonitorSchema.plugin(aggregatePaginate);

// Model
const ErrorMonitor = model("ErrorMonitor", errorMonitorSchema);

module.exports = ErrorMonitor;