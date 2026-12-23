const router = require("express").Router();
const { SitemapStream, streamToPromise } = require("sitemap");

router.get("/sitemap.xml", async (req, res) => {
  try {
    const smStream = new SitemapStream({
      hostname: "https://rupa-cafe.vercel.app"
    });

    smStream.write({ url: "/", changefreq: "daily", priority: 1.0 });

    for (const page of ["about","contact","faq","delivery-policy","refund-policy","terms-and-conditions","privacy-policy"]) {
      smStream.write({ url: "/" + page + ".html", changefreq: "monthly", priority: 0.5 });
    }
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
