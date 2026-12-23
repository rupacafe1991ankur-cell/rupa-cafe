const path = require("path");
const root = path.resolve(__dirname, "..");
require("dotenv").config({ path: path.join(root, ".env") });

const cors = require("cors");
const express = require("express");
const helmet = require("helmet");
const supabase = require("../database");

const app = express();
app.use(
  helmet({
    contentSecurityPolicy: false
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors());
app.use(express.static(path.join(root, "frontend/customer")));
app.use("/admin", express.static(path.join(root, "frontend/admin")));
app.use("/uploads", express.static(path.join(root, "uploads")));

app.get("/api/ping", (req, res) => {
  res.json({ ok: true, time: Date.now() });
});

app.use(require("./routes/sitemap"));

if (!supabase) {
  app.use(require("./routes/preview"));
} else {
  app.use(require("./routes/site"));
  app.use(require("./routes/hero"));
  app.use(require("./routes/menu"));
  app.use(require("./routes/orders"));
  app.use(require("./routes/invoices"));
  app.use(require("./routes/reviews"));
  app.use(require("./routes/coupons"));
  app.use(require("./routes/auth"));
  app.use(require("./routes/google"));
  app.use(require("./routes/favorites"));
  app.use(require("./routes/notifications"));
  app.use(require("./routes/loyalty"));
  app.use(require("./routes/reports"));
}

app.use(require("./middleware/errors"));

module.exports = app;
