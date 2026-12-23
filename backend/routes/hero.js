const {isAdmin} = require("../middleware/session");
const router = require("express").Router();
const supabase = require("../../database");
const { adminAuth } = require("../middleware/auth");
const { upload } = require("../middleware/upload");

router.post("/api/upload-hero", adminAuth, upload.single("image"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      success: false, message: "Choose an image to upload."
    });
  }

  res.json({
    success: true,
    url: req.file.path,
    publicId: req.file.filename
  });
});

// ================= HERO SLIDES =================

router.get("/api/hero-slides", async (req, res) => {
  try {
    let query = supabase.from("hero_slides").select("*");
    if (!isAdmin(req)) {
      query = query.eq("active", true);
    }
    const {data, error} = await query.order("sort_order", {ascending:true});

    if (error) {
      console.log("Hero Slides Error:", error);
      return res.status(500).json({
        success: false,
        message: "Could not complete request."
      });
    }

    res.json({
      success: true,
      data: data || []
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({
      success: false,
      message: "Could not complete request."
    });
  }
});

router.post("/api/hero-slides", adminAuth, async (req, res) => {
  try {
    const { title, subtitle, button_text, button_link, image } = req.body;

    const { data: last, error: countError } = await supabase.from("hero_slides")
      .select("sort_order").order("sort_order", {ascending:false}).limit(1);

    if (countError) {
      return res.status(500).json({
        success: false,
        message: "Could not complete request."
      });
    }

    const { data, error } = await supabase
      .from("hero_slides")
      .insert([
        {
          title,
          subtitle,
          button_text,
          button_link,
          image,
          active: req.body.active !== false,
          sort_order: Number(last?.[0]?.sort_order || 0) + 1
        }
      ])
      .select();

    if (error) {
      console.error(error);
      return res.status(500).json({
        success: false,
        message: "Could not complete request."
      });
    }

    res.json({
      success: true,
      data
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      message: "Could not complete request."
    });
  }
});

router.put("/api/hero-slides/reorder", adminAuth, async (req, res) => {
  try {
    const { slides } = req.body;

    if (!Array.isArray(slides)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Data"
      });
    }

    for (const slide of slides) {
      const { error } = await supabase
        .from("hero_slides")
        .update({
          sort_order: slide.sort_order
        })
        .eq("id", slide.id).select("id").single();

      if (error) {
        return res.status(500).json({
          success: false,
          message: "Could not complete request."
        });
      }
    }

    res.json({
      success: true
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "Could not complete request."
    });
  }
});

router.put("/api/hero-slides/:id", adminAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { title, subtitle, button_text, button_link, image, active } = req.body;

    const { data, error } = await supabase
      .from("hero_slides")
      .update({
        title,
        subtitle,
        button_text,
        button_link,
        image,
        active
      })
      .eq("id", id)
      .select().single();

    if (error) {
      return res.status(500).json({
        success: false,
        message: "Could not complete request."
      });
    }

    res.json({
      success: true,
      data
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "Could not complete request."
    });
  }
});

router.delete("/api/hero-slides/:id", adminAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { error } = await supabase
      .from("hero_slides")
      .delete()
      .eq("id", id).select("id").single();

    if (error) {
      return res.status(500).json({
        success: false,
        message: "Could not complete request."
      });
    }

    res.json({
      success: true
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "Could not complete request."
    });
  }
});

module.exports = router;
