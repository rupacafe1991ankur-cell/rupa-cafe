const session = require("../middleware/session");
const router = require("express").Router();
const supabase = require("../../database");
const { adminAuth } = require("../middleware/auth");

router.get("/api/all-points", adminAuth, async (req, res) => {
  const {data,error} = await supabase.from("points").select("*");
  if (error) return res.status(503).json({success:false, message:"Could not load loyalty points"});
  res.json(data || []);
});

router.get("/api/points/:phone", session.owner, async (req, res) => {
  const { data: user } = await supabase
    .from("points")
    .select("*")
    .eq("phone", req.params.phone)
    .single();

  res.json({
    points: user ? user.points : 0
  });
});

router.put("/api/points/:phone", adminAuth, async (req, res) => {
  const newPoints = req.body?.points;
  if (!Number.isSafeInteger(newPoints) || newPoints < 0) {
    return res.status(400).json({success:false, message:"Enter a non-negative whole number of points."});
  }

  const { error } = await supabase
    .from("points")
    .update({
      points: newPoints
    })
    .eq("phone", req.params.phone);

  if (error) {
    return res.status(500).json({
      success: false,
      message: "Could not complete request."
    });
  }

  res.json({
    success: true
  });
});

router.get("/api/loyalty-leaderboard", adminAuth, async (req, res) => {
  const { data } = await supabase
    .from("points")
    .select("*")
    .order("points", { ascending: false })
    .limit(10);

  res.json(data || []);
});

router.get("/api/top-customers", adminAuth, async (req, res) => {
  const { data: points, error } = await supabase
    .from("points")
    .select("*")
    .order("points", { ascending: false })
    .limit(10);

  if (error) {
    return res.json([]);
  }

  res.json(points || []);
});

module.exports = router;
