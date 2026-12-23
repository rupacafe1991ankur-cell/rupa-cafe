function accountText(value) {
  return String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
}
const user = JSON.parse(localStorage.getItem("rupaUser") || "null");
if (!user) {
  window.location.href = "/login.html";
}

const userIdentifier = user?.phone || user?.email || "";
if (user && !user.phone && user.email) {
  user.phone = user.email;
}

if (user) {
  document.getElementById("userName").innerText = user.name || "";
  document.getElementById("userPhone").innerText = user.phone || "";
  document.getElementById("userEmail").innerText = user.email || "";
}

async function loadFavorites() {
  if (!userIdentifier) return;
  const response = await fetch("/api/favorites/" + encodeURIComponent(userIdentifier));
  if (response.status===401) { localStorage.removeItem("rupaUser"); location.href="/login.html"; return; }
  const favorites = await response.json();
  const favItems = Array.isArray(favorites) ? favorites : [];

  document.getElementById("favoriteCount").innerText = favItems.length;
  document.getElementById("favoriteFoods").innerHTML = favItems.length
    ? favItems.map(item => `
        <div class="card">
          <div style="font-size:24px;">❤️</div>
          <h3>${accountText(item.name)}</h3>
          <p>${accountText(item.category)}</p>
          <p>₹${item.price}</p>
          <button type="button" class="btn" onclick="removeFavorite(${item.id})">❌ Remove</button>
        </div>
      `).join("")
    : `<div style="text-align:center;padding:20px;color:#666;"><h3>❤️ No Favorite Foods Yet</h3><p>Start exploring the menu and save your favorite dishes.</p></div>`;
}

async function removeFavorite(itemId) {
  if (!userIdentifier) return;
  await fetch("/api/favorites/" + encodeURIComponent(userIdentifier) + "/" + encodeURIComponent(itemId), {
    method: "DELETE"
  });
  loadFavorites();
}

async function loadPoints() {
  if (!userIdentifier) return;
  const data = await fetch("/api/points/" + encodeURIComponent(userIdentifier)).then(r => r.json());
  const points = Number(data.points || 0);
  document.getElementById("accountPoints").innerText = points;

  let tier = "Bronze";
  if (points >= 100) tier = "Silver";
  if (points >= 500) tier = "Gold";
  if (points >= 1000) tier = "Platinum";
  document.getElementById("memberTier").innerText = tier;
}

let customerOrders = [];

async function loadOrders() {
  if (!userIdentifier) return;
  try {
    const response = await fetch("/api/my-orders/" + encodeURIComponent(userIdentifier));
    const data = await response.json();
    if (!response.ok || !Array.isArray(data)) throw new Error();
    customerOrders = data;
  } catch {
    for (const id of ["orderHistory", "recentOrders"]) {
      document.getElementById(id).textContent = "Could not load orders. Refresh to try again.";
    }
    return;
  }
  const myOrders = customerOrders;
  loadRecentOrders();
  document.getElementById("orderCount").innerText = myOrders.length;

  document.getElementById("orderHistory").innerHTML = myOrders.length
    ? myOrders.map(order => `
        <div class="card">
          <h3>Order #${order.id}</h3>
          <p>${accountText(orderTypeLabel(order))}</p>
          <p>₹${order.total}</p>
          <p class="order-status ${String(order.status || "").replace(/\s/g, "")}">${order.status}</p>
          <p>Payment: ${paymentLabel(order)}</p>
          <a class="btn" href="/order-tracking.html?id=${encodeURIComponent(order.id)}">Track Order</a>
          <button type="button" class="btn" onclick="downloadInvoice(${order.id})">📥 Download Invoice</button>
          <button type="button" class="btn" onclick="reorder(${order.id})">🔄 Reorder</button>
        </div>
      `).join("")
    : "<p style='text-align:center;'>No orders found</p>";
}

function orderTypeLabel(order) {
  if (order.order_type === "takeaway") return "Take Away";
  if (order.order_type === "delivery") return "Home Delivery";
  if (!order.table_number) return "Dine In";
  const label = document.createElement("span");
  label.textContent = "Dine In · Table " + order.table_number;
  return label.innerHTML;
}

async function reorder(id) {
  const order = customerOrders.find(o => String(o.id) === String(id));
  if (!order || !Array.isArray(order.items)) return;

  const menu = await fetch("/api/menu", {cache:"no-store"}).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!Array.isArray(menu)) return alert("Menu unavailable. Please try again.");
  const cart = [];
  const changes = [];
  for (const old of order.items) {
    const item = menu.find(m => String(m.id) === String(old.id));
    if (!item || item.available === false) {
      changes.push((old.name || "Item") + " is unavailable");
      continue;
    }
    const qty = Number(old.qty) || 1;
    if (Number(item.price) !== Number(old.price)) {
      changes.push(`${accountText(item.name)}: ₹${old.price} → ₹${item.price} each`);
    }
    cart.push({...item, qty});
  }
  if (!cart.length) return alert("No items available to reorder.\n" + changes.join("\n"));
  if (changes.length) {
    const subtotal = cart.reduce((sum, item) => sum + Number(item.price) * item.qty, 0);
    if (!confirm(changes.join("\n") + "\nFood subtotal: ₹" + subtotal + "\nContinue with available items?")) return;
  }
  let type = order.order_type || order.orderType || "dinein";
  if (type === "delivery") {
    const site = await fetch("/api/site").then(r => r.ok ? r.json() : null).catch(() => null);
    if (!site) return alert("Could not check delivery availability. Please try again.");
    if (site.deliveryEnabled === false) {
      if (!confirm("Home Delivery is unavailable. Reorder for Take Away instead?")) return;
      type = "takeaway";
    }
  }
  // Reuse items at current prices. Never carry forward a table, address or discount.
  sessionStorage.setItem("reorderCheckout", JSON.stringify({cart, type, table:""}));
  window.location.href = "/#cartSection";
}

async function loadNotifications() {
  if (!userIdentifier) return;
  const notifications = await fetch("/api/notifications/" + encodeURIComponent(userIdentifier)).then(r => r.json());
  const list = Array.isArray(notifications) ? notifications : [];
  document.getElementById("notificationCount").innerText = list.length;

  document.getElementById("notificationList").innerHTML = list.length
    ? list.map(n => `
        <div class="card">
          <p>${accountText(n.message)}</p>
          <small>${accountText(n.time || "")}</small>
        </div>
      `).join("")
    : "<p style='text-align:center;'>No notifications yet</p>";
}

async function loadCouponCount() {
  const coupons = await fetch("/api/coupons").then(r => r.json());
  const activeCoupons = (Array.isArray(coupons) ? coupons : []).filter(c => c.active === true);
  const couponBox = document.getElementById("couponCount");
  if (couponBox) couponBox.innerText = activeCoupons.length;
}

function loadRecentOrders() {
  const myOrders = customerOrders.slice(0, 3);

  const box = document.getElementById("recentOrders");
  if (!box) return;

  if (!myOrders.length) {
    box.innerHTML = "<p>No recent orders</p>";
    return;
  }

  box.innerHTML = myOrders.map(order => `
    <div class="card">
      <div class="card-body">
        <h3>Order #${String(order.id).slice(-5)}</h3>
        <p>₹${order.total}</p>
        <p>${order.status}</p>
        <button type="button" class="btn" onclick="reorder(${order.id})">🔄 Order Again</button>
      </div>
    </div>
  `).join("");
}

function logoutUser() {
  fetch("/api/customer-logout",{method:"POST",keepalive:true});
  localStorage.removeItem("rupaUser");
  window.location.href = "/login.html";
}

if (user) {
  loadOrders();
  loadPoints();
  loadFavorites();
  loadNotifications();
  loadCouponCount();
}
