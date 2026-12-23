// Keep admin pages and API responses out of offline storage.
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const {request} = event;
  const url = new URL(request.url);
  if (request.mode !== "navigate" || request.method !== "GET" ||
      url.origin !== self.location.origin || !url.pathname.startsWith("/admin/")) return;
  event.respondWith(fetch(request, {cache:"no-store"}).catch(() => new Response(
    '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Rupa Cafe Admin</title><main style="font:1rem system-ui;padding:2rem"><h1>Rupa Cafe Admin</h1>' +
    '<p>You’re offline. Reconnect to view live orders and save changes.</p><a href="">Try again</a></main></html>',
    {status:503, headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}}
  )));
});
