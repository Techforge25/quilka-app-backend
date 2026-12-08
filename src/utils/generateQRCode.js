
const QRCode = require("qrcode");
const sharp = require("sharp");
const { websiteURL } = require("../constants");

// Generate QR code and add it to cover image
const generateQRCode = async (coverBuffer) => {
    // QR code dimensions
    const qrWidth = 150;
    const qrSize = 140;

    // Generate QR code
    const qrCodeBuffer = await QRCode.toBuffer(websiteURL, {
        type: "png",
        width: qrWidth,
        margin: 4,
        errorCorrectionLevel: "H",
        color: { dark: "#000000", light: "#FFFFFF" }
    });

    // Get cover dimensions
    const { width, height } = await sharp(coverBuffer).metadata();

    // Validate cover dimensions
    if (!width || !height || width < qrSize + 50 || height < qrSize + 50) throw new Error("Cover image dimensions are too small for QR code placement");

    // QR code positioning
    const padding = 10;

    const left = width - qrSize - padding;
    const top = height - qrSize - padding;

    // Create white background for QR code
    const whiteBackground = await sharp({
        create: { width: qrSize, height: qrSize, channels: 4, background: "#FFFFFF" }
    }).png().toBuffer();

    // Composite QR code onto cover image
    const finalImage = await sharp(coverBuffer).composite([
        { input: whiteBackground, left, top },
        { input: qrCodeBuffer, left: left + (qrSize - qrWidth) / 2, top: top + (qrSize - qrWidth) / 2 }
    ]).png().toBuffer();

    return finalImage;
};

module.exports = generateQRCode;