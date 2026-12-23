const session = require("../middleware/session");
const router = require("express").Router();
const supabase = require("../../database");
const { adminAuth } = require("../middleware/auth");

router.get("/api/notifications/:phone", session.owner, async (req, res) => {
  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .eq("phone", req.params.phone)
    .order("id", { ascending: false });

  if (error) {
    console.log(error);
    return res.json([]);
  }

  res.json(data || []);
});

router.delete("/api/notifications/:phone", session.owner, async (req, res) => {
  const { error } = await supabase
    .from("notifications")
    .delete()
    .eq("phone", req.params.phone);

  if (error) {
    return res.json({
      success: false
    });
  }

  res.json({
    success: true
  });
});

router.post("/api/notifications", adminAuth, async (req, res) => {
  const { error } = await supabase.from("notifications").insert({
    id: Date.now(),
    phone: req.body.phone,
    message: req.body.message,
    time: new Date().toLocaleString()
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

module.exports = router;
