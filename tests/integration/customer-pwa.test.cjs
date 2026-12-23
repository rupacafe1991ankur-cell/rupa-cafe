const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../../frontend/customer");
const read = file => fs.readFileSync(path.join(root, file));
test("customer app has its own start URL, phone icons and manifest on every page", () => {
  const manifest = JSON.parse(read("app.webmanifest"));
  assert.equal(manifest.id, "/");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.display,"standalone");
  for (const n of [180,192,512]) {
    const icon=read("images/app-"+n+".png");
    assert.equal(icon.readUInt32BE(16),n);
    assert.equal(icon.readUInt32BE(20),n);
    if(n!==180) assert.ok(manifest.icons.some(i=>i.src==="/images/app-"+n+".png"));
  }
  for (const file of fs.readdirSync(root).filter(n=>n.endsWith(".html"))) {
    const html=read(file).toString();
    assert.ok(html.includes('rel="manifest" href="/app.webmanifest"'), file);
    assert.ok(html.includes('href="/images/app-180.png"'), file);
    assert.ok(html.includes('src="/js/install.js"'),file);
  }
});
test("customer worker leaves admin, API and non-navigation requests alone", () => {
  const listeners={};
  require("node:vm").runInNewContext(read("sw.js").toString(), {
    self:{location:{origin:"https://example.org"},addEventListener:(name,fn)=>listeners[name]=fn},URL
  });
  for(const [url,method,mode] of [["/admin/login.html","GET","navigate"],["/api/order","POST","navigate"],["/api/menu","GET","navigate"],["/account.html","GET","cors"]]){
    listeners.fetch({request:{url:"https://example.org"+url,method,mode},respondWith:()=>assert.fail(url)});
  }
});
