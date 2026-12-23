const router = require("express").Router();
const fs = require("fs");
const path = require("path");
const { readJSON, menuFile, siteFile, couponsFile } = require("../../database/preview");

console.warn("Supabase is unconfigured. Serving a read-only storefront.");
router.get("/api/site", (req, res) => res.json(readJSON(siteFile, {})));
router.get("/api/menu", (req, res) => res.json(readJSON(menuFile, []).map(item =>
  item.image?.startsWith("/uploads/") && !fs.existsSync(path.join(__dirname, "../..", item.image))
    ? { ...item, image: "/images/no-image.svg" }
    : item
)));
router.get("/api/coupons", (req, res) => res.json(readJSON(couponsFile, [])));
router.get("/api/reviews", (req, res) => res.json([]));
router.get("/api/hero-slides", (req, res) => res.json({ success: true, data: [] }));
router.use("/api", (req, res) => res.status(503).json({
  success: false,
  message: "The store is in preview mode. This service is unavailable."
}));

module.exports = router;
