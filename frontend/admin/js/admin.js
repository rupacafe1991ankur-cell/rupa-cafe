function validAdminImage(file) {
  if (!file.size || file.size > 5 * 1024 * 1024 ||
      !["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type)) {
    alert("Choose a non-empty JPG, PNG or WebP image up to 5 MB.");
    return false;
  }
  return true;
}

localStorage.removeItem("adminKey");
function hasAdminSession() {
  return localStorage.getItem("adminSignedIn") || "";
}

if (!hasAdminSession() && !location.pathname.includes("login.html")) {
  location.href = "/admin/login.html";
}

function getAdminHeaders(extra = {}) {
  return {
    "Content-Type": "application/json",
    ...extra
  };
}

async function logout() {
  await fetch("/api/admin-logout",{method:"POST"});
  localStorage.removeItem("adminSignedIn");
  location.href = "/admin/login.html";
}


async function adminFetch(url, options = {}) {
  try {
    const response = await fetch(url, options);
    if (response.status === 401) logout();
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.message || "Request failed (" + response.status + ")");
    }
    const banner = document.getElementById("adminError");
    if (banner?.dataset.url === url) banner.remove();
    return response;
  } catch (err) {
    let banner = document.getElementById("adminError");
    if (!banner) {
      banner = document.createElement("p");
      banner.id = "adminError";
      banner.setAttribute("role", "alert");
      document.querySelector("main").prepend(banner);
    }
    banner.dataset.url = url;
    banner.textContent = err.message + ". Please try again.";
    throw err;
  }
}

async function saveAdminChange(url, options) {
  try {
    const response = await adminFetch(url, options);
    const result = await response.json();
    if (!result.success) throw new Error(result.message || "Change could not be saved");
    if (result.emailStatus === "failed") alert("Status saved. The email could not be sent. Please notify the customer separately.");
    return true;
  } catch (err) {
    alert(err.message);
    return false;
  }
}

async function fetchSiteConfig() {
  const response = await adminFetch("/api/site");
  return response.json();
}

function getTierLabel(points) {
  if (points >= 1000) return "Platinum";
  if (points >= 500) return "Gold";
  return points >= 100 ? "Silver" : "Bronze";
}

async function loadStoreStatus() {
  const btn = document.getElementById("storeToggleBtn");
  const text = document.getElementById("storeStatusText");
  if (!btn || !text) return;
  const site = await fetchSiteConfig();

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
    const res = await adminFetch("/api/site", {
      method: "PUT",
      headers: getAdminHeaders(),
      body: JSON.stringify({ storeClosed: !site.storeClosed })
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

window.addEventListener("load", () => loadStoreStatus().catch(console.error));

function escapeHTML(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
