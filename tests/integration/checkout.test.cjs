const assert = require("node:assert/strict");
const test = require("node:test");
Object.assign(process.env, {
  VERCEL: "1",
  SUPABASE_URL: "https://example.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "dummy",
  BREVO_SMTP_KEY: ""
});
const db = require("../../database/config/supabase");
const orders = [];
let balance = 200;
let rejectOrder = false;
db.from = table => ({
  select() { return this; },
  eq(key,value) {
    if (key === "points") this.expected = value;
    return this;
  },
  maybeSingle() { return {data:{points:balance}}; },
  update(row) { this.row = row; return this; },
  single() { return { data: table === "site_settings" ? {data: {}} : null }; },
  then(resolve) {
    if (table === "points") {
      if (this.expected !== balance) return resolve({data:[]});
      balance = this.row.points;
      return resolve({data:[{phone:"test"}]});
    }
    resolve({data: table === "menu" ? [{id: 1, name: "Tea", price: 50, available: true}] : []});
  },
  insert(row) {
    if (table === "orders" && rejectOrder) return {error:{message:"Insert failed"}};
    if (table === "orders") orders.push(row);
    return {};
  }
});

test("checkout accepts only the cash method for each order type", async t => {
  const app=require("../../backend/app");
  const session=require("../../backend/middleware/session");
  const res=Object.create(app.response);
  res.req={secret:session.digest("cookies")};
  let cookie;
  res.append=(_,value)=>{cookie=value.split(";")[0];};
  session.issue(res,"customer","test",60);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await require("node:events").once(server, "listening");
  for (const [orderType, paymentMethod, expected] of [
    ["dinein", "counter", 100], ["takeaway", "counter", 100], ["delivery", "cod", 120],
    ["delivery", "counter", null], ["dinein", "cod", null], ["takeaway", "card", null]
  ]) {
    const response = await fetch("http://127.0.0.1:" + server.address().port + "/api/order", {
      method: "POST", headers: {cookie,"Content-Type": "application/json"},
      body: JSON.stringify({phone:"test",items: [{id: 1, qty: 2}], orderType, paymentMethod,
        latitude: 29.685183, longitude: 77.6743935})
    });
    assert.equal(response.status, expected ? 200 : 400);
    const result = await response.json();
    assert.equal(result.success, !!expected);
    if (expected) {
      assert.equal(result.order.total, expected);
      assert.equal(orders.at(-1).payment_method, paymentMethod);
    }
  }
  assert.equal(orders.length, 3);
  assert.equal(balance,232); // The three signed-in orders earned 10 + 10 + 12 points.
  balance = 200; // Start the redemption scenarios with a known balance.
  const place = async overrides => fetch("http://127.0.0.1:" + server.address().port + "/api/order", {
    method: "POST", headers: {cookie,"Content-Type":"application/json"},
    body: JSON.stringify({items:[{id:1,qty:2}], phone:"test", orderType:"dinein",
      paymentMethod:"counter", loyaltyDiscount:10, total:90, ...overrides})
  });
  await t.test("refuses invalid balances, expired offers and stale totals", async () => {
    assert.equal((await place({total:100})).status,409);
    assert.equal((await place({coupon:"expired"})).status,409);
    assert.equal((await place({loyaltyDiscount:30,total:70})).status,409);
    assert.equal((await place({loyaltyDiscount:5,total:95})).status,400);
    assert.equal(balance,200);
    assert.equal(orders.length,3);
  });
  await t.test("restores reserved points on insert failure", async () => {
    rejectOrder = true;
    assert.equal((await place({})).status,500);
    rejectOrder = false;
    assert.equal(balance,200);
  });
  await t.test("deducts 100 points once and awards 9 on the discounted total", async () => {
    const result = await (await place({})).json();
    assert.equal(result.order.total,90);
    assert.equal(orders.at(-1).total,90);
    assert.equal(orders.at(-1).loyalty_discount,10);
    assert.equal(balance,109);
  });
});
