const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../../frontend/customer");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const pages = ["about","contact","faq","delivery-policy","refund-policy","terms-and-conditions","privacy-policy"];

test("customer information pages are linked, navigable and present in the sitemap", () => {
  const home = read("index.html");
  for (const slug of pages) {
    const page = read(slug + ".html");
    assert.ok(home.includes('href="/' + slug + '.html"'));
    assert.ok(read("../../backend/routes/sitemap.js").includes('"' + slug + '"'));
    assert.ok(page.includes('aria-current="page" href="/' + slug + '.html"'));
    for (const [,url] of page.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
      const [file, anchor] = url.split("#");
      const content = file === "/" ? home : read(file.slice(1));
      if (anchor) assert.ok(content.includes('id="' + anchor + '"'), url);
    }
  }
});
test("checkout links keep the cart open and account registration links both policies", () => {
  const checkout = read("index.html").split('aria-label="Checkout information"')[1].split("</nav>")[0];
  for (const slug of pages.slice(3)) assert.ok(checkout.includes('href="/' + slug + '.html" target="_blank" rel="noopener"'));
  for (const slug of pages.slice(-2)) assert.ok(read("register.html").includes('href="/' + slug + '.html"'));
});
