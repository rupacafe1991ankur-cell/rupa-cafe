const router = require("express").Router();
const supabase = require("../../database");
const { adminAuth } = require("../middleware/auth");
const { couponExpired } = require("../services/coupons");

router.get("/api/coupons", async (req, res) => {
  const { data, error } = await supabase.from("coupons").select("*");
  if (error) {
    if (require("../middleware/session").isAdmin(req)) return res.status(503).json({success:false, message:"Could not load coupons"});
    return res.json([]);
  }
  res.json((data || []).map(c => ({
    ...c, minOrder:c.min_order, expired:couponExpired(c.expiry),
    active:c.active === true && !couponExpired(c.expiry)
  })));
});

router.post("/api/coupons", adminAuth, async (req, res) => {
  const {code,discount,minOrder} = req.body;
  if (!code?.trim() || !Number.isInteger(Number(discount)) || discount < 1 || discount > 100 ||
      !Number.isInteger(Number(minOrder)) || minOrder < 0) {
    return res.status(400).json({success:false, message:"Use a 1-100% discount and a non-negative minimum."});
  }
  const { error } = await supabase.from("coupons").insert({
    code: code.trim().toUpperCase(),
    discount: Number(req.body.discount),
    min_order: Number(req.body.minOrder),
    expiry: req.body.expiry || null,
    active: req.body.active === true || req.body.active === "true"
  });

  if (error) {
    return res.json({
      success: false,
      message: "Could not complete request."
    });
  }

  res.json({
    success: true
  });
});

router.delete("/api/coupons/:code", adminAuth, async (req, res) => {
  const { error } = await supabase
    .from("coupons")
    .delete()
    .eq("code", req.params.code).select("code").single();

  res.json({
    success: !error
  });
});

module.exports = router;
