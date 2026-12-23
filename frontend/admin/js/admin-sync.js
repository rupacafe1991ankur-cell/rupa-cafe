(() => {
  const page = location.pathname.split("/").pop().replace(".html", "");
  const loaders = {
    dashboard: "loadDashboard", reviews: "loadAdminReviews", loyalty: "loadPoints",
    coupons: "loadCoupons", menu: "loadMenu", site: "loadSite", hero: "loadSlides", orders: "loadOrders"
  };
  const load = loaders[page];
  if (!load) return;

  let refreshing = false;
  async function refresh() {
    if (refreshing || document.hidden || !navigator.onLine || !localStorage.getItem("adminSignedIn")) return;
    if (document.activeElement?.matches("select, input, textarea, [contenteditable=true]")) return;
    if (document.querySelector(".form-box button:disabled, #deliveryToggleBtn:disabled, #storeToggleBtn:disabled")) return;
    refreshing = true;
    try {
      await window[load](true);
      await window.loadStoreStatus();
    } catch {
      // adminFetch displays the error. Retry on the next visible refresh.
    } finally {
      refreshing = false;
    }
  }
  window.addEventListener("online", refresh);
  window.addEventListener("pageshow", e => { if (e.persisted) refresh(); });
  document.addEventListener("visibilitychange", refresh);
  // Orders already refresh every ten seconds.
  if (page !== "orders") setInterval(refresh, page === "dashboard" ? 20000 : 30000);
})();
