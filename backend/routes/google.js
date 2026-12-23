const {mobile, variants} = require("../services/phone");
const router = require("express").Router();
const { OAuth2Client } = require("google-auth-library");
const { readCredentials, linkedCredentials } = require("../services/customer-credentials");
const bcrypt = require("bcrypt");
const db = require("../../database");
const { loginLimiter } = require("../middleware/auth");
const google = new OAuth2Client();

function clientId() {
  const id = (process.env.GOOGLE_CLIENT_ID || "").trim();
  return /^\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(id) ? id : "";
}

router.get("/api/auth/google/config", (_req, res) => {
  res.set("Cache-Control", "no-store");
  const id = clientId();
  if (!id) return res.json({enabled:false});
  res.json({enabled:true, clientId:id});
});

router.post("/api/auth/google", loginLimiter, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const fail = (status, message) => res.status(status).json({success:false, message});
  const unavailable = () => fail(503, "Google sign-in is unavailable. Please use email login.");
  const audience = clientId();
  if (!audience) return unavailable();
  const origin = req.get("origin") || "";
  const local = !process.env.VERCEL && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
  if (!local && origin !== "https://rupa-cafe.vercel.app") return fail(403, "Open the Rupa Cafe website to sign in.");
  if (!req.is("application/json")) return fail(415, "Expected JSON.");
  const phone = mobile(req.body?.phone);
  const {credential, nonce, password, action} = req.body || {};
  if (typeof credential !== "string" || !credential || credential.length > 8192 ||
      typeof nonce !== "string" || !/^[a-f0-9]{48}$/.test(nonce)) {
    return fail(400, "Please choose your Google account again.");
  }
  let claims;
  try {
    const ticket = await google.verifyIdToken({idToken:credential, audience});
    claims = ticket.getPayload();
  } catch {
    return fail(401, "Could not verify Google sign-in. Please try again.");
  }
  if (!claims?.sub || typeof claims.sub !== "string" || claims.email_verified !== true ||
      typeof claims.email !== "string" || !claims.email || claims.nonce !== nonce) {
    return fail(401, "A verified Google account is required.");
  }
  const email = claims.email.trim().toLowerCase();
  if (!email.endsWith("@gmail.com") && !claims.hd) {
    return fail(403, "Use Gmail or a managed Google account, or sign in with your café password.");
  }
  const success = user => {
    require('../middleware/session').issue(res,'customer',String(user.phone),10080);
    return res.json({success:true, user:{name:user.name, phone:user.phone, email:user.email}});
  };
  const conflict = () => fail(409, "This account is already in use. Sign in with your existing method.");
  try {
    const users = () => db.from("users");
    // Escape pattern characters so an underscore in an email is always literal.
    const match = await users().select("id,name,email,phone,password")
      .ilike("email", email.replace(/[\\%_]/g, "\\$&")).limit(2);
    if (match.error) return unavailable();
    if (match.data.length > 1) return conflict();
    const account = match.data[0];
    if (account) {
      if (account.email.toLowerCase() !== email) return conflict();
      const credentials = readCredentials(account.password);
      if (credentials.sub) return credentials.sub === claims.sub ? success(account) : conflict();
      if (action !== "link") return res.json({step:"link",email:account.email});
      if (typeof password !== "string" || !password || !await bcrypt.compare(password, credentials.hash)) {
        return fail(401, "Enter your existing Rupa Cafe password to connect this account.");
      }
      const updated = await users().update({password:linkedCredentials(claims.sub, credentials.hash)})
        .eq("id",account.id).not("password","like","google:v1:%").select("id").maybeSingle();
      if (updated.error || !updated.data) return conflict();
      return success(account);
    }
    if (action !== "register") return res.json({step:"register",email});
    if (typeof phone !== "string" || !/^\d{10}$/.test(phone)) return fail(400, "Enter a 10-digit phone number.");
    const existing = await users().select("id").in("phone",variants(phone)).limit(1);
    if (existing.error) return unavailable();
    if (existing.data.length) return fail(409, "This phone is already registered. Use your existing login.");
    const name = (claims.name || email.split("@")[0]).replace(/[<>]/g, "").trim().slice(0,80) || "Customer";
    const user = {name, email, phone};
    const result = await users().insert({...user, password:linkedCredentials(claims.sub)});
    if (result.error) return result.error.code === "23505" ? conflict() : unavailable();
    return success(user);
  } catch {
    return unavailable();
  }
});
module.exports = router;
