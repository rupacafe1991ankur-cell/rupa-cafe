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
  const favorites = await fetch("/api/favorites/" + encodeURIComponent(userIdentifier)).then(r => r.json());
  const menu = await fetch("/api/menu").then(r => r.json());

  const favItems = (Array.isArray(favorites) ? favorites : [])
    .map(f => menu.find(m => String(m.id) === String(f.itemId)))
    .filter(Boolean);

  document.getElementById("favoriteCount").innerText = favItems.length;
  document.getElementById("favoriteFoods").innerHTML = favItems.length
    ? favItems.map(item => `
        <div class="card">
          <div style="font-size:24px;">❤️</div>
          <h3>${item.name}</h3>
          <p>${item.category}</p>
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

async function loadOrders() {
  if (!userIdentifier) return;
  const orders = await fetch("/api/orders").then(r => r.json());
  const myOrders = (Array.isArray(orders) ? orders : []).filter(o => String(o.phone) === String(userIdentifier));
  document.getElementById("orderCount").innerText = myOrders.length;

  document.getElementById("orderHistory").innerHTML = myOrders.length
    ? myOrders.map(order => `
        <div class="card">
          <h3>Order #${order.id}</h3>
          <p>₹${order.total}</p>
          <p class="order-status ${String(order.status || "").replace(/\s/g, "")}">${order.status}</p>
          <button type="button" class="btn" onclick="downloadInvoice(${order.id})">📥 Download Invoice</button>
          <button type="button" class="btn" onclick="reorder(${order.id})">🔄 Reorder</button>
        </div>
      `).join("")
    : "<p style='text-align:center;'>No orders found</p>";
}

async function reorder(id) {
  const orders = await fetch("/api/orders").then(r => r.json());
  const order = (Array.isArray(orders) ? orders : []).find(o => String(o.id) === String(id));
  if (!order || !Array.isArray(order.items)) return;

  localStorage.setItem("reorderCart", JSON.stringify(order.items));
  alert("Items added for reorder");
  window.location.href = "/";
}

async function loadNotifications() {
  if (!userIdentifier) return;
  const notifications = await fetch("/api/notifications/" + encodeURIComponent(userIdentifier)).then(r => r.json());
  const list = Array.isArray(notifications) ? notifications : [];
  document.getElementById("notificationCount").innerText = list.length;

  document.getElementById("notificationList").innerHTML = list.length
    ? list.map(n => `
        <div class="card">
          <p>${n.message}</p>
          <small>${n.time || ""}</small>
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

async function loadRecentOrders() {
  if (!userIdentifier) return;
  const orders = await fetch("/api/orders").then(r => r.json());
  const myOrders = (Array.isArray(orders) ? orders : [])
    .filter(o => String(o.phone) === String(userIdentifier))
    .sort((a, b) => Number(b.id) - Number(a.id))
    .slice(0, 3);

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
  localStorage.removeItem("rupaUser");
  window.location.href = "/login.html";
}

if (user) {
  loadOrders();
  loadPoints();
  loadFavorites();
  loadNotifications();
  loadCouponCount();
  loadRecentOrders();
}
