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

  const {phone} = req.params;
  if (!/^0?\d{10}$/.test(phone)) return res.status(400).json({success:false,message:"Invalid phone number."});
  const fail = () => res.status(503).json({success:false,message:"Could not save loyalty points."});
  const updated = await supabase.from("points").update({points:newPoints})
    .eq("phone",phone).select("phone").maybeSingle();
  if (updated.error) return fail();
  if (!updated.data) {
    // Registration alone does not create a points row. Never grant points to an unknown phone.
    const customer = await supabase.from("users").select("phone").eq("phone",phone).maybeSingle();
    if (customer.error) return fail();
    if (!customer.data) return res.status(404).json({success:false,message:"Customer not found."});
    const created = await supabase.from("points").insert({phone,points:newPoints});
    if (created.error?.code === "23505") {
      return res.status(409).json({success:false,message:"Balance changed. Refresh and try again."});
    }
    if (created.error) return fail();
  }
  res.json({success:true});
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
