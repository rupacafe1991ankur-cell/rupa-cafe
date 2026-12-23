const rateLimit = require("express-rate-limit");

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: {
    success: false,
    message: "Too many login attempts. Try again later."
  }
});

function adminAuth(req, res, next) {
  const token = req.headers["x-admin-key"];
  if (!process.env.ADMIN_KEY || token !== process.env.ADMIN_KEY) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized"
    });
  }
  next();
}

module.exports = { adminAuth, loginLimiter };
