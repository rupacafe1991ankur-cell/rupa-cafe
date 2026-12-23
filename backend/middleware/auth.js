const rateLimit = require("express-rate-limit");
const { isAdmin } = require("./session");

function limit(max, skipSuccessfulRequests=false) {
  return rateLimit({
    windowMs: 15 * 60 * 1000, max, skipSuccessfulRequests,
    standardHeaders:true, legacyHeaders:false,
    message:{success:false,message:"Too many attempts. Try again later."}
  });
}
function adminAuth(req,res,next) {
  if (!isAdmin(req)) return res.status(401).json({success:false,message:"Unauthorized"});
  next();
}
module.exports = {adminAuth,loginLimiter:limit(10),limit};
