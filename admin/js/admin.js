function getAdminKey() {
  return localStorage.getItem("adminKey") || "";
}

if (!getAdminKey() && !location.pathname.includes("login.html")) {
  location.href = "/admin/login.html";
}

function getAdminHeaders(extra = {}) {
  return {
    "Content-Type": "application/json",
    ...extra,
    "x-admin-key": getAdminKey()
  };
}

function logout() {
  localStorage.removeItem("adminKey");
  location.href = "/admin/login.html";
}

async function fetchSiteConfig() {
  try {
    const res = await fetch("/api/site");
    if (!res.ok) return {};
    const data = await res.json();
    return data && typeof data === "object" ? data : {};
  } catch (err) {
    console.error("Failed to fetch site config:", err);
    return {};
  }
}

async function loadStoreStatus() {
  const site = await fetchSiteConfig();
  const btn = document.getElementById("storeToggleBtn");
  const text = document.getElementById("storeStatusText");
  if (!btn || !text) return;

  const closed = site.storeClosed === true;
  btn.innerText = closed ? "🟢 Open Store" : "🔴 Close Store";
  text.innerHTML = closed
    ? "<span class='status-pill status-off'>Store Closed</span>"
    : "<span class='status-pill status-on'>Store Open</span>";
}

async function toggleStoreStatus() {
  const btn = document.getElementById("storeToggleBtn");
  try {
    if (btn) btn.disabled = true;
    const site = await fetchSiteConfig();
    const res = await fetch("/api/site", {
      method: "PUT",
      headers: getAdminHeaders(),
      body: JSON.stringify({ ...site, storeClosed: !site.storeClosed })
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok || result.success === false) {
      alert(result.message || "Unable to update store status");
      return;
    }
    await loadStoreStatus();
  } catch (err) {
    console.error("Toggle store error:", err);
    alert("Network error while updating store status");
  } finally {
    if (btn) btn.disabled = false;
  }
}

window.addEventListener("load", loadStoreStatus);
