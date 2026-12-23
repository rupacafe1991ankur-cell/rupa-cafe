const {isAdmin} = require("../middleware/session");
const router = require("express").Router();
const supabase = require("../../database");
const { adminAuth } = require("../middleware/auth");

router.get("/api/reviews", async (req, res) => {
  let query = supabase.from("reviews").select("*");
  if (!isAdmin(req)) {
    query = query.eq("approved", true);
  }
  const { data, error } = await query.order("id", { ascending: false });

  if (error) {
    if (isAdmin(req)) return res.status(503).json({success:false, message:"Could not load reviews"});
    return res.json([]);
  }

  res.json(data || []);
});

router.post("/api/reviews", require("../middleware/auth").limit(12), async (req, res) => {
  if (!String(req.body.name || "").trim() || !String(req.body.review || "").trim()) {
    return res.status(400).json({success:false,message:"Enter a name and review."});
  }
  const review = {
    id: Date.now(),
    name: req.body.name || "",
    rating: req.body.rating || "⭐⭐⭐⭐⭐",
    review: req.body.review || "",
    time: new Date().toLocaleDateString(),
    approved: false
  };

  const { error } = await supabase.from("reviews").insert(review);
  if (error) {
    return res.json({
      success: false
    });
  }

  res.json({
    success: true
  });
});

router.delete("/api/reviews/:id", adminAuth, async (req, res) => {
  const { error } = await supabase
    .from("reviews")
    .delete()
    .eq("id", Number(req.params.id)).select("id").single();

  res.json({
    success: !error
  });
});

router.put("/api/reviews/:id/approve", adminAuth, async (req, res) => {
  const { error } = await supabase
    .from("reviews")
    .update({
      approved: true
    })
    .eq("id", Number(req.params.id)).select("id").single();

  res.json({
    success: !error
  });
});

module.exports = router;
