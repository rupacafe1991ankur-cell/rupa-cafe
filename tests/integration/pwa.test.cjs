const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const dir = path.resolve(__dirname, "../../frontend/admin");
test("admin installation is scoped to the admin site and includes phone icons", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "app.webmanifest")));
  assert.equal(manifest.scope, "/admin/");
  assert.equal(manifest.start_url, "/admin/dashboard.html");
  assert.equal(manifest.display, "standalone");
  for (const n of [180, 192, 512]) {
    const icon = fs.readFileSync(path.join(dir, "icon-" + n + ".png"));
    assert.equal(icon.readUInt32BE(16), n);
    assert.equal(icon.readUInt32BE(20), n);
    if (n !== 180) assert.ok(manifest.icons.some(i => i.src === "/admin/icon-" + n + ".png"));
  }
  for (const page of fs.readdirSync(dir).filter(f => f.endsWith(".html"))) {
    const html = fs.readFileSync(path.join(dir, page), "utf8");
    assert.match(html, /rel="manifest" href="\/admin\/app.webmanifest"/);
    assert.match(html, /rel="apple-touch-icon"/);
  }
});
