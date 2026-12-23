const router = require("express").Router();
const supabase = require("../../database");
const bcrypt = require("bcrypt");
const { sendCafeMail, reportMailFailure } = require("../services/mail");
const { loginLimiter } = require("../middleware/auth");

const { readCredentials, replacePassword } = require("../services/customer-credentials");

const otpStore = Object.create(null);
const verifiedOtpUsers = Object.create(null);

router.post("/api/register", async (req, res) => {
  try {
    const { name, phone, email, password } = req.body;

    if (!name?.trim() || !email || !phone || !password) {
      return res.json({
        success: false,
        message: "All fields required"
      });
    }

    if (!/^\d{10}$/.test(phone) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({success:false,message:"Enter a valid email and 10-digit phone number."});
    }
    const [byPhone, byEmail] = await Promise.all([
      supabase.from("users").select("phone").eq("phone",phone).limit(1),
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
        message: error.message
      });
    }

    res.json({
      success: true
    });
  } catch (err) {
    console.log(err);
    res.json({
      success: false,
      message: err.message
    });
  }
});

router.post("/api/login", loginLimiter, async (req, res) => {
  try {
    const { data: user } = await supabase
      .from("users")
      .select("*")
      .eq("email", req.body.email)
      .single();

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

    delete user.password;

    res.json({
      success: true,
      user
    });
  } catch (err) {
    console.log(err);
    res.json({
      success: false,
      message: err.message
    });
  }
});

router.post("/api/admin-login", (req, res) => {
  if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD || !process.env.ADMIN_KEY) {
    return res.status(503).json({ success: false, message: "Admin login is unavailable." });
  }
  const username = (req.body.username || "").trim();
  const password = (req.body.password || "").trim();

  if (username === process.env.ADMIN_USERNAME && password === process.env.ADMIN_PASSWORD) {
    return res.json({
      success: true,
      adminKey: process.env.ADMIN_KEY
    });
  }

  return res.json({
    success: false,
    message: "Invalid Admin Credentials"
  });
});

router.post("/api/reset-password", async (req, res) => {
  try {
    if (!(verifiedOtpUsers[req.body.email] > Date.now())) {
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

    const { error } = await supabase
      .from("users")
      .update({
        password: replacePassword(user.password, hashedPassword)
      })
      .eq("email", req.body.email);

    if (error) {
      return res.json({
        success: false,
        message: error.message
      });
    }

    delete verifiedOtpUsers[req.body.email];
    res.json({
      success: true
    });
  } catch (err) {
    console.log(err);
    res.json({
      success: false,
      message: err.message
    });
  }
});

router.post("/api/send-otp", async (req, res) => {
  try {
    const { data: user } = await supabase
      .from("users")
      .select("*")
      .eq("email", req.body.email)
      .single();

    if (!user) {
      return res.json({
        success: false,
        message: "Email not found"
      });
    }

    const otp = String(require("node:crypto").randomInt(100000, 1000000));
    delete otpStore[req.body.email];
    delete verifiedOtpUsers[req.body.email];

    await sendCafeMail(user.email, "Rupa Cafe Password Reset OTP",
      `<h2>Your OTP is ${otp}</h2><p>Valid for 10 minutes.</p>`);
    otpStore[req.body.email] = {code:otp, expires:Date.now() + 600000};

    res.json({
      success: true
    });
  } catch (err) {
    reportMailFailure("Password reset", err);
    res.status(503).json({success:false, message:"Email delivery unavailable. Please try again later."});
  }
});

router.post("/api/verify-otp", (req, res) => {
  const email = (req.body.email || "").trim();
  const enteredOtp = (req.body.otp || "").trim();
  const storedOtp = otpStore[email];
  if (!storedOtp || storedOtp.expires <= Date.now() || storedOtp.code !== enteredOtp) {
    return res.json({
      success: false,
      message: "Invalid OTP"
    });
  }

  delete otpStore[email];
  verifiedOtpUsers[email] = Date.now() + 600000;
  res.json({
    success: true
  });
});

module.exports = router;
