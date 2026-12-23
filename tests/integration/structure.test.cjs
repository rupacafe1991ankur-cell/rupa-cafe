const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");

test("order success shows only the current order's table", () => {
  const html = require("node:fs").readFileSync(require.resolve("../../frontend/customer/order-success.html"),"utf8");
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const [saved, expected] of [
    [JSON.stringify({id:"42",table:"12"}), "Dine In · Table 12"],
    [JSON.stringify({id:"41",table:"7"}), ""],
    [null, ""], ["bad data", ""]
  ]) {
    const table = {hidden:true,textContent:""};
    require("node:vm").runInNewContext(script, {
      localStorage:{getItem:()=>"42"},
      sessionStorage:{getItem:key=>key==="orderTable"?saved:null,removeItem(){}},
      document:{getElementById:id=>id==="orderTable"?table:{}}
    });
    assert.equal(table.textContent,expected);
    assert.equal(table.hidden,!expected);
  }
});

test("checkout lists the featured coupon once and excludes expired offers", () => {
  const source = require("node:fs").readFileSync(require.resolve("../../frontend/customer/js/app.js"), "utf8");
  const offers = require("node:vm").runInNewContext(
    source.slice(source.indexOf("function checkoutOffers("), source.indexOf("function offerCard(")) + "\ncheckoutOffers"
  );
  const first = { code: "CAFE15", active: true };
  const second = { code: "CAFE20", active: true };
  const result = offers([{ active: false }, first, { active: true, expired: true }, second]);
  assert.equal(result.featured, first);
  assert.deepEqual([...result.others], [second]);
  assert.equal(offers([first]).others.length, 0);
  assert.equal(offers([]).featured, undefined);
});

// Keep this suite offline even when the developer has a configured .env.
process.env.SUPABASE_URL = "";
process.env.SUPABASE_SERVICE_ROLE_KEY = "";
const app = require("../../api");
let base, server;

test.before(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
});
test.after(() => server.close());

test("customer and admin pages keep their original public URLs", async () => {
  const customer = ["index", "account", "login", "register", "forgot-password", "order-success", "order-tracking"];
  const admin = ["login", "dashboard", "menu", "orders", "hero", "site", "coupons", "loyalty", "reviews"];
  for (const url of ["/", ...customer.map(p => "/" + p + ".html"), ...admin.map(p => "/admin/" + p + ".html")]) {
    const response = await fetch(base + url);
    assert.equal(response.status, 200, url);
    assert.match(response.headers.get("content-type"), /text\/html/);
    assert.match(await response.text(), /<body\b/i, url);
  }
});

test("assets resolve without exposing server or database files", async () => {
  for (const url of ["/css/style.css", "/js/app.js", "/js/account.js", "/js/auth-form.js", "/js/payment-label.js",
    "/images/chap-lollypop.jpg", "/images/no-image.svg", "/sounds/beep.mp3",
    "/admin/css/style.css", "/admin/js/admin.js", "/admin/js/hero.js"]) {
    const response = await fetch(base + url, { method: "HEAD" });
    assert.equal(response.status, 200, url);
    assert.ok(Number(response.headers.get("content-length")) > 0, url);
  }
  for (const url of ["/.env", "/database/legacy/data/users.json", "/database/preview/menu.json", "/backend/app.js", "/server.js"]) {
    assert.equal((await fetch(base + url, { method: "HEAD" })).status, 404, url);
  }
});

test("preview reads the relocated data and rejects checkout", async () => {
  assert.equal((await fetch(base + "/sitemap.xml")).status, 200);
  const menu = await (await fetch(base + "/api/menu")).json();
  assert.ok(Array.isArray(menu) && menu.length);
  assert.deepEqual(await (await fetch(base + "/api/site")).json(), require("../../database/preview/site.json"));
  assert.deepEqual(await (await fetch(base + "/api/coupons")).json(), require("../../database/preview/coupons.json"));
  assert.equal((await fetch(base + "/api/order", { method: "POST" })).status, 503);
});
