const {mobile} = require("../services/phone");
const crypto = require("node:crypto");
const cookieParser = require("cookie-parser");
const db = require("../../database");

const production = Boolean(process.env.VERCEL || process.env.NODE_ENV === "production");
// Never sign with the old admin key, which legacy clients received.
if (process.env.SESSION_SECRET && Buffer.byteLength(process.env.SESSION_SECRET)<32) {
  throw new Error("SESSION_SECRET requires at least 32 bytes.");
}
if (process.env.VERCEL_ENV === "production" && !process.env.SESSION_SECRET) {
  throw new Error("Production requires SESSION_SECRET.");
}
const root = process.env.SESSION_SECRET || crypto.randomBytes(32);
const digest = value => crypto.createHmac("sha256", root).update("rupa:v1:" + value).digest("hex");
const parse = cookieParser(digest("cookies"));
const options = {httpOnly:true, secure:production, sameSite:"lax", path:"/"};
const name = role => (production ? "__Host-" : "") + "rupa-" + role;
function issue(res, role, subject, minutes) {
  const maxAge = minutes * 60000;
  res.cookie(name(role), {role, subject, until:Date.now()+maxAge}, {...options, signed:true, maxAge});
}
function read(req, role) {
  const token = req.signedCookies?.[name(role)];
  return token?.role === role && token.until > Date.now() ? token.subject : null;
}
function clear(res, role) {
  res.clearCookie(name(role), options);
}
const isAdmin = req => read(req,"admin") === true;
function denied(res, status=401) {
  return res.status(status).json({success:false, message:status===401 ?
    "Please log in again." : "Use the phone number linked to your account."});
}
function owner(req,res,next) {
  const phone = read(req,"customer");
  if (!phone) return denied(res);
  const supplied = req.params.phone ?? req.body.phone;
  if (phone !== supplied && (!mobile(phone) || mobile(supplied) !== mobile(phone))) return denied(res,403);
  // Always query and write using the account's stored identity, even for old 0-prefixed records.
  if (req.params.phone !== undefined) req.params.phone = phone;
  else req.body.phone = phone;
  next();
}
async function orderOwner(req,res,next) {
  if (isAdmin(req) && req.method === "GET") return next();
  const phone = read(req,"customer");
  if (!phone) return denied(res);
  try {
    const {data,error} = await db.from("orders").select("phone").eq("id",req.params.id).maybeSingle();
    if (error) throw error;
    if (!data || String(data.phone)!==phone) return res.status(404).json({success:false,message:"Order not found."});
    next();
  } catch (err) { next(err); }
}
function protect(req,res,next) {
  res.set("Cache-Control","private, no-store");
  const origin = req.get("Origin");
  const local = !production && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (!["GET","HEAD","OPTIONS"].includes(req.method) &&
      (req.get("Sec-Fetch-Site")==="cross-site" ||
       (origin && origin!=="https://rupa-cafe.vercel.app" && !local))) {
    return res.status(403).json({success:false,message:"Invalid request origin."});
  }
  parse(req,res,next);
}
module.exports = {issue,read,clear,isAdmin,owner,orderOwner,protect,digest};
