const multer = require("multer");

module.exports = function handleError(err, req, res, next) {
  if (err instanceof multer.MulterError) {
    const tooLarge = err.code === "LIMIT_FILE_SIZE";
    return res.status(tooLarge ? 413 : 400).json({
      success: false, message: tooLarge ? "Choose an image up to 5 MB." : "Invalid image upload."
    });
  }
  if (err.status === 415) return res.status(415).json({success:false, message:err.message});
  if (err.http_code) {
    console.error("Image upload failed", err.http_code);
    return res.status(502).json({success:false, message:"Image upload failed. Check the file and Cloudinary configuration."});
  }
  if ([400,413].includes(err.status)) return res.status(err.status).json({success:false,message:"Invalid request body."});
  console.error("Server Error:", err.code || err.name);
  if (req.path.startsWith("/api/")) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error"
    });
  }
  res.status(500).send("Internal Server Error");
};
