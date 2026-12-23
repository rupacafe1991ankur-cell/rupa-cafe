const router = require("express").Router();
const supabase = require("../../database");
const { adminAuth } = require("../middleware/auth");
const { upload, discardNewUpload } = require("../middleware/upload");
const { foodDescription, menuItemForDisplay } = require("../services/menu");

router.get("/api/menu", async (req, res) => {
  const { data, error } = await supabase
    .from("menu")
    .select("*")
    .order("id");

  if (error) {
    return res.status(503).json({success:false, message:"Could not load menu"});
  }

  res.json((data || []).map(menuItemForDisplay));
});

async function validateFood(req, res, next) {
  const {name, category, price} = req.body;
  if (typeof name !== "string" || !name.trim() || typeof category !== "string" || !category.trim() ||
      !Number.isFinite(Number(price)) || Number(price) <= 0) {
    await discardNewUpload(req.file);
    return res.status(400).json({success:false,message:"Enter a name, category and positive price."});
  }
  next();
}

function foodFields(req) {
  const {name, category, price, desc, available, popular, bestSeller, image} = req.body;
  const fields = {
    name:name.trim(), category:category.trim(), price:Number(price), description:foodDescription(desc),
    available:String(available) === "true", popular:String(popular) === "true",
    best_seller:String(bestSeller) === "true"
  };
  if (req.file || typeof image === "string") fields.image = req.file?.path || image.trim();
  return fields;
}

router.post("/api/menu", adminAuth, upload.single("image"), validateFood, async (req, res) => {
  const item = {id:Date.now(), image:"", ...foodFields(req)};
  const {error} = await supabase.from("menu").insert(item);

  if (error) {
    if (error.code) await discardNewUpload(req.file);
    return res.json({
      success: false,
      message: "Could not complete request.",
      error
    });
  }

  res.json({
    success: true,
    item
  });
});

router.put("/api/menu/:id", adminAuth, upload.single("image"), validateFood, async (req, res) => {
  const {error} = await supabase.from("menu").update(foodFields(req))
    .eq("id", Number(req.params.id)).select("id").single();

  if (error) {
    if (error.code) await discardNewUpload(req.file);
    return res.json({
      success: false,
      message: "Could not complete request."
    });
  }

  res.json({
    success: true
  });
});

router.put("/api/menu/:id/availability", adminAuth, async (req, res) => {
  const { error } = await supabase
    .from("menu")
    .update({
      available: req.body.available === true || req.body.available === "true"
    })
    .eq("id", Number(req.params.id)).select("id").single();

  if (error) {
    return res.json({
      success: false
    });
  }

  res.json({
    success: true
  });
});

router.delete("/api/menu/:id", adminAuth, async (req, res) => {
  try {
    const { error } = await supabase
      .from("menu")
      .delete()
      .eq("id", Number(req.params.id)).select("id").single();

    if (error) {
      console.log("DELETE MENU ERROR:", error);
      return res.status(500).json({
        success: false,
        message: "Could not complete request."
      });
    }

    return res.json({
      success: true
    });
  } catch (err) {
    console.log(err);
    return res.status(500).json({
      success: false,
      message: "Could not complete request."
    });
  }
});

module.exports = router;
