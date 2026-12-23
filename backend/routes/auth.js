const {mobile, variants} = require("../services/phone");
const router = require("express").Router();
const supabase = require("../../database");
const bcrypt = require("bcrypt");
const { sendCafeMail, reportMailFailure } = require("../services/mail");
const { loginLimiter, limit } = require("../middleware/auth");

const { readCredentials, replacePassword } = require("../services/customer-credentials");

const {issue,read,clear,digest} = require("../middleware/session");
router.post(["/api/register","/api/login","/api/send-otp","/api/verify-otp","/api/reset-password","/api/admin-login"],(req,res,next)=>{
  if (!req.body || Object.values(req.body).some(v=>typeof v!=="string" || v.length>512)) {
    return res.status(400).json({success:false,message:"Invalid input."});
  }
  if (["/api/register","/api/reset-password"].includes(req.path) &&
      (!req.body.password || req.body.password.length<8 || Buffer.byteLength(req.body.password)>72)) {
    return res.status(400).json({success:false,message:"Use at least 8 characters and at most 72 bytes for your password."});
  }
  next();
});
router.post("/api/admin-logout", (req,res)=>{clear(res,"admin");res.json({success:true});});
router.post("/api/customer-logout", (req,res)=>{clear(res,"customer");res.json({success:true});});
router.post("/api/register", limit(15), async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const phone = mobile(req.body.phone);

    if (!name?.trim() || !email || !req.body.phone || !password) {
      return res.json({
        success: false,
        message: "All fields required"
      });
    }

    if (!phone || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({success:false,message:"Enter a valid email and 10-digit phone number."});
    }
    const [byPhone, byEmail] = await Promise.all([
      supabase.from("users").select("phone").in("phone",variants(phone)).limit(1),
      supabase.from("users").select("email").eq("email",email).limit(1)
    ]);
    if (byPhone.error || byEmail.error) return res.status(503).json({success:false,message:"Could not check account. Try again."});

    if (byPhone.data.length || byEmail.data.length) {
      return res.json({
        success: false,
        message: "Email or phone already registered. Please log in."
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const { error } = await supabase.from("users").insert({
      name,
      phone,
      email,
      password: hashedPassword
    });

    if (error) {
      return res.json({
        success: false,
        message: "Account request failed."
      });
    }

    res.json({
      success: true
    });
  } catch (err) {
    console.error("Account request failed",err.name);
    res.json({
      success: false,
      message: "Account request failed."
    });
  }
});

router.post("/api/login", loginLimiter, async (req, res) => {
  try {
    const input = (req.body.phone || "").trim();
    const phone = mobile(input);
    // Preserve exact login for existing short legacy records only. Never infer a missing digit.
    const legacy = /^\d{9}$/.test(input);
    if ((!phone && !legacy) || !req.body.password) {
      return res.status(400).json({success:false,message:"Enter your registered mobile number and password."});
    }
    const {data, error} = await supabase.from("users").select("name,email,phone,password")
      .in("phone",phone ? variants(phone) : [input]).limit(2);
    if (error) return res.status(503).json({success:false,message:"Login unavailable. Please try again."});
    const user = data?.length === 1 ? data[0] : null;
    if (!user) {
      return res.json({
        success: false,
        message: "Invalid Credentials"
      });
    }

    const {hash} = readCredentials(user.password);
    const match = hash && await bcrypt.compare(req.body.password, hash);
    if (!match) {
      return res.json({
        success: false,
        message: "Invalid Credentials"
      });
    }

    issue(res,"customer",String(user.phone),10080);

    res.json({
      success: true,
      user:{name:user.name,phone:user.phone,email:user.email}
    });
  } catch (err) {
    console.error("Account request failed",err.name);
    res.json({
      success: false,
      message: "Account request failed."
    });
  }
});

router.post("/api/admin-login", limit(10,true), (req, res) => {
  if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD) {
    return res.status(503).json({ success: false, message: "Admin login is unavailable." });
  }
  const username = String(req.body.username || "").trim();
  const password = String(req.body.password || "").trim();

  if (username === process.env.ADMIN_USERNAME && password === process.env.ADMIN_PASSWORD) {
    issue(res,"admin",true,480);
    return res.json({success:true});
  }

  return res.status(401).json({
    success: false,
    message: "Invalid Admin Credentials"
  });
});

router.post("/api/reset-password", async (req, res) => {
  try {
    const grant = read(req,"reset");
    if (!grant || grant.email !== req.body.email) {
      return res.json({
        success: false,
        message: "OTP Verification Required"
      });
    }

    const hashedPassword = await bcrypt.hash(req.body.password, 10);

    const { data: user } = await supabase
      .from("users")
      .select("*")
      .eq("email", req.body.email)
      .single();

    if (!user) {
      return res.json({
        success: false,
        message: "Email Not Found"
      });
    }

    if (grant.version !== digest("version:"+user.password)) return res.status(403).json({success:false,message:"Request a new OTP."});
    const { error, data:changed } = await supabase
      .from("users")
      .update({
        password: replacePassword(user.password, hashedPassword)
      })
      .eq("email", req.body.email).eq("password",user.password).select("phone").maybeSingle();

    if (error || !changed) {
      return res.json({
        success: false,
        message: "Account request failed."
      });
    }

    clear(res,"reset");
    res.json({
      success: true
    });
  } catch (err) {
    console.error("Account request failed",err.name);
    res.json({
      success: false,
      message: "Account request failed."
    });
  }
});

router.post("/api/send-otp", limit(5), async (req, res) => {
  try {
    const { data: user } = await supabase
      .from("users")
      .select("*")
      .eq("email", req.body.email)
      .single();

    if (!user) {
      return res.json({success:true});
    }

    const otp = String(require("node:crypto").randomInt(100000, 1000000));
    clear(res,"reset");
    clear(res,"challenge");
    await sendCafeMail(user.email, "Rupa Cafe Password Reset OTP",
      `<h2>Your OTP is ${otp}</h2><p>Valid for 10 minutes.</p>`);
    issue(res,"challenge",{email:user.email,version:digest("version:"+user.password),proof:digest("otp:"+user.email+":"+otp)},10);

    res.json({
      success: true
    });
  } catch (err) {
    reportMailFailure("Password reset", err);
    res.status(503).json({success:false, message:"Email delivery unavailable. Please try again later."});
  }
});

router.post("/api/verify-otp", limit(8), (req, res) => {
  const email = (req.body.email || "").trim();
  const enteredOtp = (req.body.otp || "").trim();
  const challenge = read(req,"challenge");
  if (!challenge || challenge.email!==email || challenge.proof!==digest("otp:"+email+":"+enteredOtp)) {
    return res.json({
      success: false,
      message: "Invalid OTP"
    });
  }

  clear(res,"challenge");
  issue(res,"reset",{email,version:challenge.version},10);
  res.json({
    success: true
  });
});

module.exports = router;
