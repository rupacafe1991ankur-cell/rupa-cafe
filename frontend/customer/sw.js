// Only customer page navigations get a fallback. Never store account data or queue orders.
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const {request} = event;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || /^\/(admin|api)(\/|$)/i.test(url.pathname)) return;
  if (url.pathname !== "/" && !/^\/[\w-]+\.html$/.test(url.pathname)) return;
  event.respondWith(fetch(request, {cache:"no-store"}).catch(() => new Response(
    '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Rupa Cafe | Offline</title></head><body style="background:#faf7f2;font:1rem system-ui;padding:2rem">' +
    '<main><h1>Rupa Cafe</h1><p>You are offline. Reconnect to see the menu and check your orders.</p>' +
    '<p>If you just placed an order, check My Account before ordering again.</p>' +
    '<a href="">Try again</a></main></body></html>',
    {status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}}
  )));
});
