const app = require("./backend/app");

const PORT = process.env.PORT || 3000;

if (require.main === module && !process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log("======================================");
    console.log("✅ Rupa Cafe server running");
    console.log("🌐 Environment:", process.env.NODE_ENV || "development");
    console.log("🚀 Port:", PORT);
    console.log("======================================");
  });
}

module.exports = app;
