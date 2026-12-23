const router = require("express").Router();
const { SitemapStream, streamToPromise } = require("sitemap");

router.get("/sitemap.xml", async (req, res) => {
  try {
    const smStream = new SitemapStream({
      hostname: "https://rupacafe.in"
    });

    smStream.write({ url: "/", changefreq: "daily", priority: 1.0 });

    smStream.end();

    const sitemap = await streamToPromise(smStream);
    res.header("Content-Type", "application/xml");
    res.send(sitemap.toString());
  } catch (err) {
    console.log(err);
    res.status(500).end();
  }
});

module.exports = router;
