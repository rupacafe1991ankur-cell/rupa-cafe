const session = require("../middleware/session");
const router = require("express").Router();
const supabase = require("../../database");
const { menuItemForDisplay } = require("../services/menu");

router.get("/api/favorites/:phone", session.owner, async (req, res) => {
  try {
    const { data: favorites, error: favError } = await supabase
      .from("favorites")
      .select("*")
      .eq("phone", req.params.phone);

    if (favError || !favorites?.length) {
      return res.json([]);
    }

    const { data: menu, error: menuError } = await supabase.from("menu").select("*").in("id",favorites.map(f=>f.item_id));

    if (menuError) {
      return res.json([]);
    }

    const userFavs = (favorites || [])
      .map((f) => {
        const item = (menu || []).find((m) => String(m.id) === String(f.item_id));
        return item || null;
      })
      .filter(Boolean);

    res.json(userFavs.map(menuItemForDisplay));
  } catch (err) {
    console.log("Favorites Error:", err);
    res.status(500).json([]);
  }
});

router.post("/api/favorites", session.owner, async (req, res) => {
  const { data: exists } = await supabase
    .from("favorites")
    .select("*")
    .eq("phone", req.body.phone)
    .eq("item_id", req.body.itemId)
    .single();

  if (exists) {
    return res.json({
      success: false,
      message: "Already Favorite"
    });
  }

  const { error } = await supabase.from("favorites").insert({
    phone: req.body.phone,
    item_id: req.body.itemId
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

router.delete("/api/favorites/:phone/:itemId", session.owner, async (req, res) => {
  const { error } = await supabase
    .from("favorites")
    .delete()
    .eq("phone", req.params.phone)
    .eq("item_id", req.params.itemId);

  if (error) {
    return res.json({
      success: false
    });
  }

  res.json({
    success: true
  });
});

module.exports = router;
