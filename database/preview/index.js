const fs = require("fs");
const path = require("path");

const menuFile = path.join(__dirname, "menu.json");
const siteFile = path.join(__dirname, "site.json");
const couponsFile = path.join(__dirname, "coupons.json");

function readJSON(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    return fallback;
  }
}

module.exports = { readJSON, menuFile, siteFile, couponsFile };
