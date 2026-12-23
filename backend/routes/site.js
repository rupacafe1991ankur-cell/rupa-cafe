const router = require("express").Router();
const supabase = require("../../database");
const { adminAuth } = require("../middleware/auth");

// Site settings
router.get("/api/site", async (req, res) => {
  const { data, error } = await supabase
    .from("site_settings")
    .select("*")
    .eq("id", 1)
    .single();

  if (error) {
    return res.status(503).json({success:false, message:"Could not load settings"});
  }

  res.json(data.data || {});
});

router.put("/api/site", adminAuth, async (req, res) => {
  const table = () => supabase.from("site_settings");
  const {data: row, error: readError} = await table().select("data").eq("id", 1).single();
  if (readError || !row) return res.status(503).json({success:false, message:"Settings unavailable"});
  const {error} = await table().update({data:{...row.data, ...req.body}}).eq("id", 1).select("id").single();
  if (error) return res.status(500).json({success:false, message:"Settings could not be saved"});
  res.json({success:true});
});

module.exports = router;
