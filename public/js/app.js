let menu = [];
let filteredCategory = "all";
let cart = [];
let redeemedPoints = 0;
let appliedCoupon = "";
let currentCoupon = null;
let discount = 0;
let pointsDiscount = 0;
let subtotal = 0;
let selected = null;
let heroSlides = [];
let heroIndex = 0;
let heroInterval = null;

const cafeLat = 29.685183;
const cafeLng = 77.6743935;

function placeholder(name) {
  return "data:image/svg+xml;utf8," + encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='500' height='300'>
      <rect width='100%' height='100%' fill='#ffcc00'/>
      <text x='50%' y='50%' font-size='32' text-anchor='middle' fill='#9b2b16'>${name || "Food"}</text>
    </svg>`
  );
}

function addToCart(item) {
  if (window.storeClosed) {
    alert("🚫 Store Closed. Come Back Tomorrow.");
    return;
  }

  const existing = cart.find(c => c.id === item.id);
  if (existing) {
    existing.qty = (existing.qty || 1) + 1;
  } else {
    cart.push({ ...item, qty: 1 });
  }
  renderCart();
}

async function loadHeroSlides() {
  try {
    const res = await fetch("/api/hero-slides");
    const json = await res.json();
    if (!json.success || !Array.isArray(json.data) || json.data.length === 0) {
      return false;
    }

    heroSlides = json.data;
    heroIndex = 0;
    updateHeroSlide();

    if (heroInterval) clearInterval(heroInterval);
    heroInterval = setInterval(() => {
      heroIndex = (heroIndex + 1) % heroSlides.length;
      updateHeroSlide();
    }, 5000);

    return true;
  } catch (e) {
    console.log(e);
    return false;
  }
}

function updateHeroSlide() {
  const slide = heroSlides[heroIndex];
  if (!slide) return;

  const hero = document.getElementById("heroSlider");
  if (hero && slide.image) {
    hero.style.backgroundImage = `url("${slide.image}")`;
    hero.style.backgroundSize = "cover";
    hero.style.backgroundPosition = "center";
    hero.style.backgroundRepeat = "no-repeat";
  }

  const titleEl = document.getElementById("sliderTitle");
  const textEl = document.getElementById("sliderText");
  const btn = document.querySelector(".hero-btn");

  if (titleEl) titleEl.innerText = slide.title || "";
  if (textEl) textEl.innerText = slide.subtitle || "";
  if (btn) {
    btn.innerText = slide.button_text || "Explore Menu";
    btn.href = slide.button_link || "#menu";
  }
}

async function loadSite() {
  const site = await fetch("/api/site").then(r => r.json());
  const heroLoaded = await loadHeroSlides();

  window.storeClosed = site.storeClosed === true;
  const overlay = document.getElementById("storeClosedOverlay");
  if (overlay) {
    overlay.style.display = window.storeClosed ? "flex" : "none";
  }

  const floatingWhatsapp = document.getElementById("floatingWhatsapp");
  if (floatingWhatsapp && site.whatsapp) {
    floatingWhatsapp.href = site.whatsapp.startsWith("http")
      ? site.whatsapp
      : "https://wa.me/" + String(site.whatsapp).replace(/\D/g, "");
  }

  const offerEl = document.getElementById("offerText");
  const contactEl = document.getElementById("contactText");
  const copyrightEl = document.getElementById("copyrightText");
  if (offerEl) offerEl.innerText = site.offer || "";
  if (contactEl) contactEl.innerText = site.contact || "";
  if (copyrightEl) copyrightEl.innerText = site.copyright || "© 2026 Rupa Cafe";

  const insta = document.getElementById("instagramLink");
  if (insta && site.instagram) insta.href = site.instagram;

  const fb = document.getElementById("facebookLink");
  if (fb && site.facebook) fb.href = site.facebook;

  console.log(heroLoaded ? "Hero Manager Loaded" : "Using Fallback Hero");

  menu = await fetch("/api/menu").then(r => r.json());
  showMenu();

  const searchBox = document.getElementById("searchFood");
  if (searchBox) {
    searchBox.addEventListener("input", showMenu);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const orderType = document.getElementById("orderType");
  const phoneInput = document.getElementById("phone");
  if (phoneInput) {
    phoneInput.addEventListener("input", loadPoints);
  }

  if (orderType) {
    orderType.addEventListener("change", function () {
      const deliveryBox = document.getElementById("deliveryBox");
      const tableBox = document.getElementById("tableBox");
      const paymentSelect = document.getElementById("paymentMethod");
      const etaEl = document.getElementById("deliveryETA");

      if (this.value === "delivery") {
        if (paymentSelect) {
          paymentSelect.innerHTML = `<option value="cod">Cash On Delivery</option>`;
          paymentSelect.value = "cod";
        }
        if (etaEl) etaEl.innerHTML = "🛵 Estimated Delivery: 30-40 Minutes";
        if (deliveryBox) deliveryBox.style.display = "block";
        if (tableBox) tableBox.style.display = "none";
      } else if (this.value === "takeaway") {
        if (paymentSelect) {
          paymentSelect.innerHTML = `<option value="counter">Pay At Counter</option>`;
          paymentSelect.value = "counter";
        }
        if (deliveryBox) deliveryBox.style.display = "none";
        if (tableBox) tableBox.style.display = "none";
      } else {
        if (paymentSelect) {
          paymentSelect.innerHTML = `<option value="counter">Pay At Counter</option>`;
          paymentSelect.value = "counter";
        }
        if (etaEl) etaEl.innerHTML = "🍽️ Serving Time: 10-15 Minutes";
        if (deliveryBox) deliveryBox.style.display = "none";
        if (tableBox) tableBox.style.display = "block";
      }
      renderCart();
    });

    orderType.dispatchEvent(new Event("change"));
  }

  renderCart();

  const params = new URLSearchParams(window.location.search);
  const tableFromQR = params.get("table");
  if (tableFromQR) {
    const tableInput = document.getElementById("tableNumber");
    if (orderType) {
      orderType.value = "dinein";
      orderType.dispatchEvent(new Event("change"));
    }
    if (tableInput) {
      tableInput.value = tableFromQR;
      tableInput.readOnly = true;
      tableInput.style.background = "#f5f5f5";
    }
  }
});

function showMenu() {
  const categoryFilters = document.getElementById("categoryFilters");
  if (categoryFilters) {
    const categories = [...new Set(menu.map(item => item.category).filter(Boolean))];
    categoryFilters.innerHTML =
      `<button type="button" class="btn" onclick="filterCategory('all')">All</button>` +
      categories.map(category => `<button type="button" class="btn" onclick="filterCategory('${String(category).replace(/'/g, "\\'")}')">${category}</button>`).join("");
  }

  const searchValue = document.getElementById("searchFood")?.value?.toLowerCase() || "";
  const filteredMenu = menu.filter(item => {
    const searchMatch = String(item.name || "").toLowerCase().includes(searchValue);
    const categoryMatch = filteredCategory === "all" || item.category === filteredCategory;
    return searchMatch && categoryMatch;
  });

  const menuListEl = document.getElementById("menuList");
  if (menuListEl) {
    menuListEl.innerHTML = filteredMenu.map(item => {
      const ok = item.available !== false;
      const idx = menu.indexOf(item);
      return `
        <div class="card reveal">
          <img class="food-img" src="${item.image || placeholder(item.name)}" alt="${item.name}">
          <div class="card-body">
            <h3>
              ${item.name}
              ${item.bestSeller ? '<span class="popular-badge">⭐ Best Seller</span>' : ""}
              ${item.popular ? '<span class="popular-badge">🔥 Popular</span>' : ""}
            </h3>
            <p>${item.category || ""}</p>
            <p>₹${item.price}</p>
            <p>${ok ? "Available" : "Not Available"}</p>
            <button type="button" class="btn" onclick="openItem(${idx})">View</button>
            <button type="button" class="btn" onclick="addFavorite(${item.id})">❤️ Favorite</button>
          </div>
        </div>
      `;
    }).join("");
  }

  const bestSellerList = document.getElementById("bestSellerList");
  if (bestSellerList) {
    bestSellerList.innerHTML = menu
      .filter(item => item.bestSeller === true || item.bestSeller === "true")
      .map(item => {
        const idx = menu.indexOf(item);
        return `
          <div class="card best-seller-card reveal">
            <img class="food-img" src="${item.image || placeholder(item.name)}" alt="${item.name}">
            <div class="card-body">
              <h3>
                ${item.name}
                ${item.popular ? '<span class="popular-badge">🔥 Popular</span>' : ""}
              </h3>
              <p>⭐ Best Seller</p>
              <p>₹${item.price}</p>
              <button type="button" class="btn" onclick="openItem(${idx})">View</button>
            </div>
          </div>
        `;
      }).join("");
  }

  revealOnScroll();
}

function filterCategory(category) {
  filteredCategory = category;
  showMenu();
}

function openItem(index) {
  selected = menu[index];
  if (!selected) return;

  document.getElementById("popupImg").src = selected.image || placeholder(selected.name);
  document.getElementById("popupName").innerText = selected.name;
  document.getElementById("popupCategory").innerText = selected.category || "";
  document.getElementById("popupDesc").innerText = selected.desc || selected.description || "Fresh and delicious food.";
  document.getElementById("popupPrice").innerText = "₹" + selected.price;
  document.getElementById("popupStatus").innerText = selected.available !== false ? "Available" : "Not Available";

  const popupBtn = document.getElementById("popupBtn");
  if (popupBtn) popupBtn.disabled = selected.available === false;

  const recommendations = menu
    .filter(item => item.id !== selected.id && item.category === selected.category)
    .slice(0, 3);

  const recommendationBox = document.getElementById("recommendations");
  if (recommendationBox) {
    recommendationBox.innerHTML = recommendations.map(item => `
      <div class="card">
        <img class="food-img" src="${item.image || placeholder(item.name)}" alt="${item.name}">
        <div class="card-body">
          <h4>${item.name}</h4>
          <p>₹${item.price}</p>
          <button type="button" class="btn small" onclick="addRecommendation(${item.id})">Add</button>
        </div>
      </div>
    `).join("");
  }

  document.getElementById("popup").style.display = "flex";
  updatePopupQty();
}

function closePopup() {
  selected = null;
  document.getElementById("popup").style.display = "none";
}

function addSelected() {
  if (!selected) return;
  if (selected.available === false) {
    alert("Food not available");
    return;
  }
  addToCart(selected);
  updatePopupQty();
}

function updatePopupQty() {
  if (!selected) return;
  const item = cart.find(c => c.id === selected.id);
  const box = document.getElementById("popupQtyBox");
  if (!box) return;

  if (!item) {
    box.innerHTML = `<button type="button" id="popupBtn" class="btn" onclick="addSelected()">ADD</button>`;
    return;
  }

  box.innerHTML = `
    <button type="button" class="btn small" onclick="popupDecrease()">-</button>
    <span style="margin:0 10px;font-weight:bold;">${item.qty}</span>
    <button type="button" class="btn small" onclick="popupIncrease()">+</button>
  `;
}

function popupIncrease() {
  const item = cart.find(c => c.id === selected.id);
  if (item) {
    item.qty++;
    renderCart();
    updatePopupQty();
  }
}

function popupDecrease() {
  const item = cart.find(c => c.id === selected.id);
  if (!item) return;
  item.qty--;
  if (item.qty <= 0) {
    cart = cart.filter(c => c.id !== selected.id);
  }
  renderCart();
  updatePopupQty();
}

function renderCart() {
  const cartItemsEl = document.getElementById("cartItems");
  const totalEl = document.getElementById("total");

  if (cart.length === 0) {
    if (cartItemsEl) cartItemsEl.innerHTML = "<h3>Cart Empty</h3>";
    subtotal = 0;
    discount = 0;
    pointsDiscount = 0;
    redeemedPoints = 0;
    currentCoupon = null;
    appliedCoupon = "";

    const couponInput = document.getElementById("couponCode");
    if (couponInput) couponInput.value = "";

    if (document.getElementById("subtotal")) document.getElementById("subtotal").innerText = "0";
    if (document.getElementById("discountAmount")) document.getElementById("discountAmount").innerText = "0";
    if (document.getElementById("summaryPointsDiscount")) document.getElementById("summaryPointsDiscount").innerText = "0";
    if (totalEl) totalEl.innerText = "0";

    const discountText = document.getElementById("discountText");
    if (discountText) discountText.innerText = "Discount ₹0";

    const pointsText = document.getElementById("pointsDiscount");
    if (pointsText) pointsText.innerText = "Points Discount ₹0";
    return;
  }

  if (cartItemsEl) {
    cartItemsEl.innerHTML = cart.map((item, index) => `
      <div style="display:flex;justify-content:space-between;align-items:center;margin:10px 0;padding:10px;background:#f5f5f5;border-radius:10px;">
        <div>
          <b>${item.name}</b><br>
          ₹${Number(item.price) * item.qty}
        </div>
        <div>
          <button type="button" class="btn small" onclick="decreaseQty(${index})">-</button>
          <span style="margin:0 10px;font-weight:bold;">${item.qty}</span>
          <button type="button" class="btn small" onclick="increaseQty(${index})">+</button>
        </div>
      </div>
    `).join("");
  }

  subtotal = cart.reduce((sum, item) => sum + Number(item.price) * item.qty, 0);
  if (currentCoupon) {
    discount = subtotal >= (currentCoupon.minOrder || 0)
      ? Math.round(subtotal * (currentCoupon.discount / 100))
      : 0;
  }

  const orderType = document.getElementById("orderType")?.value || "dinein";
  const delivery = orderType === "delivery"
    ? Number(document.getElementById("deliveryCharge")?.innerText || 0)
    : 0;

  const deliveryRow = document.getElementById("summaryDeliveryRow");
  if (deliveryRow) {
    deliveryRow.style.display = orderType === "delivery" ? "block" : "none";
  }

  if (document.getElementById("subtotal")) document.getElementById("subtotal").innerText = subtotal;
  if (document.getElementById("discountAmount")) document.getElementById("discountAmount").innerText = discount;
  if (document.getElementById("summaryPointsDiscount")) document.getElementById("summaryPointsDiscount").innerText = pointsDiscount;
  if (document.getElementById("discountText")) document.getElementById("discountText").innerText = "Discount ₹" + discount;
  if (document.getElementById("summaryDelivery")) document.getElementById("summaryDelivery").innerText = delivery;

  const finalTotal = Math.max(0, subtotal + delivery - discount - pointsDiscount);
  if (totalEl) totalEl.innerText = finalTotal;
}

function removeCart(index) {
  cart.splice(index, 1);
  renderCart();
}

async function applyCoupon() {
  discount = 0;
  currentCoupon = null;
  appliedCoupon = "";

  const code = document.getElementById("couponCode").value.trim().toUpperCase();
  if (!code) {
    alert("Enter Coupon Code");
    return;
  }

  const coupons = await fetch("/api/coupons").then(r => r.json());
  const coupon = Array.isArray(coupons) ? coupons.find(c => c.code === code) : null;
  if (!coupon) {
    alert("Invalid Coupon");
    return;
  }
  if (!coupon.active) {
    alert("Coupon is inactive");
    return;
  }
  if (coupon.expiry && new Date(coupon.expiry) < new Date()) {
    alert("Coupon expired");
    return;
  }

  const currentSubtotal = cart.reduce((sum, item) => sum + Number(item.price) * item.qty, 0);
  if (currentSubtotal < (coupon.minOrder || 0)) {
    alert("Minimum order ₹" + coupon.minOrder + " required");
    return;
  }

  appliedCoupon = coupon.code;
  currentCoupon = coupon;
  discount = Math.round(currentSubtotal * (coupon.discount / 100));
  document.getElementById("discountText").innerText = `Discount ₹${discount}`;
  renderCart();
  alert("🎉 Coupon Applied Successfully");
}

function getLocation() {
  if (!navigator.geolocation) {
    alert("Location not supported");
    return;
  }
  navigator.geolocation.getCurrentPosition(pos => {
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    document.getElementById("latitude").value = lat;
    document.getElementById("longitude").value = lng;
    document.getElementById("mapLink").innerHTML = `<a target="_blank" rel="noopener" href="https://maps.google.com/?q=${lat},${lng}">View Selected Location</a>`;
    calculateDelivery(lat, lng);
  });
}

function calculateDelivery(lat, lng) {
  const distance = getDistanceFromLatLonInKm(cafeLat, cafeLng, lat, lng);
  let charge = 0;
  if (distance <= 1) {
    charge = 20;
  } else if (distance <= 2) {
    charge = 30;
  } else {
    document.getElementById("deliveryCharge").innerText = 0;
    renderCart();
    alert("🚫 Delivery available only within 2 KM of Rupa Cafe.");
    return;
  }
  document.getElementById("deliveryCharge").innerText = charge;
  renderCart();
}

function getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function deg2rad(deg) {
  return deg * (Math.PI / 180);
}

function resetOrderForm(orderId, customerVal, phoneVal, orderTypeVal, totalVal) {
  const msg = `🍽️ New Order\nOrder ID: ${orderId}\nCustomer: ${customerVal}\nPhone: ${phoneVal}\nType: ${orderTypeVal}\nTotal: ₹${totalVal}`;
  const whatsappBtn = document.getElementById("whatsappOrder");
  if (whatsappBtn) {
    whatsappBtn.href = "https://wa.me/918445089869?text=" + encodeURIComponent(msg);
    whatsappBtn.style.display = "inline-block";
  }

  cart = [];
  appliedCoupon = "";
  currentCoupon = null;
  discount = 0;
  pointsDiscount = 0;
  redeemedPoints = 0;
  renderCart();

  document.getElementById("customer").value = "";
  document.getElementById("phone").value = "";
  document.getElementById("address").value = "";
  if (document.getElementById("tableNumber")) document.getElementById("tableNumber").value = "";
  if (document.getElementById("landmark")) document.getElementById("landmark").value = "";
  if (document.getElementById("latitude")) document.getElementById("latitude").value = "";
  if (document.getElementById("longitude")) document.getElementById("longitude").value = "";
  if (document.getElementById("deliveryCharge")) document.getElementById("deliveryCharge").innerText = "0";
  if (document.getElementById("mapLink")) document.getElementById("mapLink").innerHTML = "";
}

async function placeOrder() {
  const site = await fetch("/api/site").then(r => r.json());
  if (site.storeClosed) {
    alert("🚫 Store Closed. Come Back Tomorrow.");
    return;
  }

  const user = JSON.parse(localStorage.getItem("rupaUser") || "null");
  if (!user) {
    if (confirm("You need to login before placing an order. Login now?")) {
      window.location.href = "/login.html";
    }
    return;
  }

  const customerVal = document.getElementById("customer").value.trim();
  const phoneVal = document.getElementById("phone").value.trim();
  const addressVal = document.getElementById("address").value.trim();
  const tableNumberVal = document.getElementById("tableNumber")?.value.trim() || "";
  const orderTypeVal = document.getElementById("orderType").value;
  const paymentMethod = document.getElementById("paymentMethod").value;
  const landmarkVal = document.getElementById("landmark")?.value || "";
  const latitudeVal = document.getElementById("latitude")?.value || "";
  const longitudeVal = document.getElementById("longitude")?.value || "";
  const manualLocVal = document.getElementById("manualLocation")?.value.trim() || "";

  const deliveryChargeVal = orderTypeVal === "delivery"
    ? Number(document.getElementById("deliveryCharge")?.innerText || 0)
    : 0;

  if (customerVal === "" || phoneVal === "" || cart.length === 0) {
    alert("Fill details");
    return;
  }

  if (orderTypeVal === "delivery" && (manualLocVal === "" || latitudeVal === "" || longitudeVal === "")) {
    alert("📍 Please select your delivery location before placing the order.");
    return;
  }

  const foodTotal = cart.reduce((sum, item) => sum + Number(item.price) * item.qty, 0);
  const totalVal = Math.max(0, foodTotal + deliveryChargeVal - discount - pointsDiscount);
  const fullAddress = addressVal + (manualLocVal ? `\n\nDelivery Address:\n${manualLocVal}` : "");

  const res = await fetch("/api/order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tableNumber: tableNumberVal,
      customer: customerVal,
      phone: phoneVal,
      address: fullAddress,
      orderType: orderTypeVal,
      landmark: landmarkVal,
      latitude: latitudeVal,
      longitude: longitudeVal,
      deliveryCharge: deliveryChargeVal,
      items: cart,
      total: totalVal,
      paymentMethod,
      coupon: appliedCoupon,
      couponDiscount: discount,
      loyaltyDiscount: pointsDiscount,
      status: "Pending"
    })
  });

  const data = await res.json();
  if (!data.success) {
    alert(data.message || "Order failed");
    return;
  }

  if (paymentMethod === "counter" || paymentMethod === "cod") {
    if (redeemedPoints > 0) {
      await fetch("/api/redeem-points", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phoneVal, points: redeemedPoints })
      });
    }
    localStorage.setItem("lastOrderId", data.order.id);
    resetOrderForm(data.order.id, customerVal, phoneVal, orderTypeVal, totalVal);
    alert("Order Placed Successfully.");
    window.location.href = "/order-success.html";
    return;
  }

  const rpOrder = await fetch("/api/create-razorpay-order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount: totalVal })
  }).then(r => r.json());

  const razorpayConfig = await fetch("/api/razorpay-key").then(r => r.json());

  const options = {
    key: razorpayConfig.key,
    amount: rpOrder.amount,
    currency: "INR",
    order_id: rpOrder.id,
    name: "Rupa Cafe",
    description: "Food Order",
    prefill: { name: customerVal, contact: phoneVal },
    method: { upi: true, card: true, netbanking: true, wallet: true },
    modal: {
      ondismiss: function () {
        alert("Payment cancelled. Order saved with Pending Payment status.");
      }
    },
    handler: async function (response) {
      await fetch("/api/payment-success", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: data.order.id,
          paymentId: response.razorpay_payment_id,
          razorpayOrderId: response.razorpay_order_id,
          razorpaySignature: response.razorpay_signature
        })
      });

      if (redeemedPoints > 0) {
        await fetch("/api/redeem-points", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: phoneVal, points: redeemedPoints })
        });
      }

      localStorage.setItem("lastOrderId", data.order.id);
      resetOrderForm(data.order.id, customerVal, phoneVal, orderTypeVal, totalVal);
      window.location.href = "/order-success.html";
    },
    theme: { color: "#e31b23" }
  };

  const rzp = new Razorpay(options);
  rzp.on("payment.failed", function (response) {
    alert("Payment Failed. Order saved as Pending Payment.");
    console.log(response.error);
  });
  rzp.open();
}

window.addEventListener("load", function () {
  const btn = document.getElementById("trackBtn");
  if (!btn) return;

  btn.addEventListener("click", async function () {
    const id = document.getElementById("trackId").value.trim();
    if (!id) {
      alert("Enter Order ID");
      return;
    }

    const res = await fetch("/api/order/" + encodeURIComponent(id));
    const data = await res.json();
    if (!data.success || !data.order) {
      document.getElementById("trackResult").innerHTML = "Order Not Found";
      return;
    }

    const currentStatus = data.order.status;
    const statuses = ["Pending", "Accepted", "Preparing", "Ready", "Delivered"];
    let html = '<div class="tracking-bar">';
    statuses.forEach(status => {
      const active = statuses.indexOf(status) <= statuses.indexOf(currentStatus);
      html += `<div class="step ${active ? "active" : ""}">${status}</div>`;
    });
    html += `</div><h3>Order #${data.order.id}</h3><p>Current Status: <b>${currentStatus}</b></p>`;
    if (data.order.status === "Pending") {
      html += `<button type="button" class="btn cancel-order-btn" onclick="cancelOrder('${data.order.id}')">❌ Cancel Order</button>`;
    }
    document.getElementById("trackResult").innerHTML = html;
  });
});

async function submitReview() {
  const name = document.getElementById("reviewName").value.trim();
  const rating = document.getElementById("reviewRating").value;
  const review = document.getElementById("reviewText").value.trim();
  if (!name || !review) {
    alert("Fill all fields");
    return;
  }

  const res = await fetch("/api/reviews", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, rating, review })
  });
  const data = await res.json();
  if (data.success) {
    alert("Thank you for your review ❤️");
    document.getElementById("reviewName").value = "";
    document.getElementById("reviewText").value = "";
  }
}

async function loadReviews() {
  const reviews = await fetch("/api/reviews").then(r => r.json());
  const box = document.getElementById("reviewsList");
  if (!box || !Array.isArray(reviews)) return;

  const approvedReviews = reviews.filter(r => r.approved === true);
  box.innerHTML = approvedReviews.map(r => `
    <div class="card">
      <h3>${r.rating}</h3>
      <p>${r.review}</p>
      <div style="margin-top:10px;font-weight:bold;color:#168a3a;">
        👤 ${r.name}
        <span style="background:#168a3a;color:white;padding:4px 8px;border-radius:20px;font-size:11px;margin-left:8px;display:inline-block;">✔ Verified Customer</span>
        <br><small style="color:#666;">🕒 ${r.time || ""}</small>
      </div>
    </div>
  `).join("");
}

function toggleMenu() {
  const nav = document.querySelector(".nav");
  const header = document.querySelector(".header");
  if (!nav) return;
  if (header) header.classList.remove("header-hidden");
  nav.classList.toggle("show");
}

function revealOnScroll() {
  const reveals = document.querySelectorAll(".reveal");
  reveals.forEach(item => {
    const windowHeight = window.innerHeight;
    const elementTop = item.getBoundingClientRect().top;
    if (elementTop < windowHeight - 100) {
      item.classList.add("active");
    }
  });
}

window.addEventListener("scroll", revealOnScroll);
revealOnScroll();

async function loadPoints() {
  const phoneVal = document.getElementById("phone")?.value.trim() || "";
  if (phoneVal.length < 10) return;
  const data = await fetch("/api/points/" + encodeURIComponent(phoneVal)).then(r => r.json());
  const el = document.getElementById("userPoints");
  if (el) el.innerText = data.points || 0;
}

async function redeemPoints() {
  const points = Number(document.getElementById("userPoints").innerText);
  if (points < 100) {
    alert("Minimum 100 points required");
    return;
  }
  redeemedPoints = Math.floor(points / 100) * 100;
  pointsDiscount = redeemedPoints / 10;
  document.getElementById("pointsDiscount").innerText = "Points Discount ₹" + pointsDiscount;
  document.getElementById("userPoints").innerText = points - redeemedPoints;
  renderCart();
  alert("Points redeemed successfully");
}

window.addEventListener("load", () => {
  const user = JSON.parse(localStorage.getItem("rupaUser") || "null");
  if (!user) return;
  const customerInput = document.getElementById("customer");
  const phoneInput = document.getElementById("phone");
  if (customerInput) customerInput.value = user.name || "";
  if (phoneInput && user.phone) {
    phoneInput.value = user.phone;
    loadPoints();
  }
});

const reorderCart = JSON.parse(localStorage.getItem("reorderCart") || "null");
if (Array.isArray(reorderCart) && reorderCart.length) {
  cart = reorderCart;
  renderCart();
  localStorage.removeItem("reorderCart");
}

function logoutUser() {
  localStorage.removeItem("rupaUser");
  alert("Logged Out");
  window.location.reload();
}

async function addFavorite(itemId) {
  const user = JSON.parse(localStorage.getItem("rupaUser") || "null");
  if (!user) {
    alert("Please login first");
    window.location.href = "/login.html";
    return;
  }
  const res = await fetch("/api/favorites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone: user.phone || user.email, itemId })
  });
  const data = await res.json();
  alert(data.success ? "Added to Favorites ❤️" : (data.message || "Could not add favorite"));
}

function addRecommendation(id) {
  const item = menu.find(m => m.id === id);
  if (!item) return;
  addToCart(item);
  alert(item.name + " added to cart");
}

async function loadDeals() {
  const coupons = await fetch("/api/coupons").then(r => r.json());
  const activeCoupons = (Array.isArray(coupons) ? coupons : []).filter(c => c.active === true);
  const box = document.getElementById("couponDeals");
  if (!box) return;

  box.innerHTML = activeCoupons.map(c => `
    <div class="card">
      <h3>🎟 ${c.code}</h3>
      <p>${c.discount}% OFF</p>
      <p>Min Order ₹${c.minOrder || 0}</p>
      <button type="button" class="btn" onclick="applyDealCoupon('${c.code}')">🎟 Apply Coupon</button>
    </div>
  `).join("");
}

function applyDealCoupon(code) {
  const couponInput = document.getElementById("couponCode");
  if (!couponInput) return;
  couponInput.value = code;
  applyCoupon();
}

async function loadFeaturedCoupon() {
  const coupons = await fetch("/api/coupons").then(r => r.json());
  const coupon = Array.isArray(coupons) ? coupons.find(c => c.active === true) : null;
  const box = document.getElementById("featuredCoupon");
  if (!box) return;
  if (!coupon) {
    box.style.display = "none";
    return;
  }
  box.innerHTML = `
    <h2>🔥 ${coupon.code}</h2>
    <p>${coupon.discount}% OFF</p>
    <p>Minimum Order ₹${coupon.minOrder || 0}</p>
    <button type="button" class="btn" onclick="applyDealCoupon('${coupon.code}')">🎟 Apply Coupon</button>
  `;
}

function increaseQty(index) {
  if (!cart[index]) return;
  cart[index].qty++;
  renderCart();
  updatePopupQty();
}

function decreaseQty(index) {
  if (!cart[index]) return;
  cart[index].qty--;
  if (cart[index].qty <= 0) cart.splice(index, 1);
  renderCart();
  updatePopupQty();
}

function goDelivery() {
  const orderType = document.getElementById("orderType");
  if (orderType) {
    orderType.value = "delivery";
    orderType.dispatchEvent(new Event("change"));
  }
  setTimeout(() => {
    document.getElementById("menu")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 100);
}

function goDineIn() {
  const orderType = document.getElementById("orderType");
  if (orderType) {
    orderType.value = "dinein";
    orderType.dispatchEvent(new Event("change"));
  }
  setTimeout(() => {
    document.getElementById("menu")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 100);
}

async function openCouponPopup() {
  const popup = document.getElementById("couponPopup");
  popup.style.display = "flex";
  const coupons = await fetch("/api/coupons").then(r => r.json());
  document.getElementById("couponPopupList").innerHTML = (Array.isArray(coupons) ? coupons : []).map(c => `
    <div style="padding:15px;border:1px solid #ddd;margin-bottom:10px;border-radius:10px;">
      <h3>${c.code}</h3>
      <p>${c.discount}% OFF</p>
      <button type="button" class="btn" onclick="applyDealCoupon('${c.code}');closeCouponPopup();">Apply</button>
    </div>
  `).join("");
}

function closeCouponPopup() {
  document.getElementById("couponPopup").style.display = "none";
}

let locationTimer;
async function searchLocation() {
  clearTimeout(locationTimer);
  locationTimer = setTimeout(async () => {
    const query = document.getElementById("manualLocation").value.trim();
    const box = document.getElementById("locationSuggestions");
    if (query.length < 3) {
      if (box) box.style.display = "none";
      return;
    }

    const results = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}`).then(r => r.json());
    if (!box) return;
    box.innerHTML = results.slice(0, 5).map(place => {
      const safeName = String(place.display_name || "").replace(/'/g, "");
      return `<div class="location-item" onclick="selectLocation('${safeName}','${place.lat}','${place.lon}')">${place.display_name}</div>`;
    }).join("");
    box.style.display = results.length ? "block" : "none";
  }, 400);
}

function selectLocation(address, lat, lon) {
  document.getElementById("manualLocation").value = address;
  document.getElementById("locationSuggestions").style.display = "none";
  document.getElementById("latitude").value = lat;
  document.getElementById("longitude").value = lon;
  document.getElementById("mapLink").innerHTML = `<b>📍 Delivery Address</b><br>${address}`;
  calculateDelivery(Number(lat), Number(lon));
}

document.addEventListener("DOMContentLoaded", function () {
  if (window.innerWidth <= 768) {
    document.body.classList.add("social-hidden");
    const toggleBtn = document.getElementById("socialToggleBtn");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", function () {
        document.body.classList.toggle("social-hidden");
      });
    }
  }

  const filterBtn = document.getElementById("filterToggleBtn");
  const wrapper = document.getElementById("categoryFiltersWrapper");
  if (filterBtn && wrapper) {
    filterBtn.addEventListener("click", function () {
      const isOpen = wrapper.style.display === "block";
      wrapper.style.display = isOpen ? "none" : "block";
      filterBtn.innerHTML = isOpen ? "🔍 Browse Categories" : "🔼 Hide Categories";
    });
  }
});

document.addEventListener("click", function (e) {
  const nav = document.querySelector(".nav");
  const menuBtn = document.querySelector(".menu-toggle");
  if (window.innerWidth <= 768 && nav && nav.classList.contains("show") && !nav.contains(e.target) && (!menuBtn || !menuBtn.contains(e.target))) {
    nav.classList.remove("show");
  }
});

if (window.innerWidth <= 768) {
  let lastScrollTop = 0;
  window.addEventListener("scroll", function () {
    const header = document.querySelector(".header");
    const nav = document.querySelector(".nav");
    if (!header) return;
    if (nav && nav.classList.contains("show")) {
      header.classList.remove("header-hidden");
      return;
    }
    const currentScroll = window.pageYOffset || document.documentElement.scrollTop;
    if (currentScroll < lastScrollTop - 10) {
      header.classList.remove("header-hidden");
    } else if (currentScroll > lastScrollTop + 10) {
      header.classList.add("header-hidden");
    }
    lastScrollTop = currentScroll <= 0 ? 0 : currentScroll;
  }, { passive: true });
}

async function cancelOrder(orderId) {
  if (!confirm("Are you sure you want to cancel this order?")) return;
  const res = await fetch("/api/order/" + encodeURIComponent(orderId) + "/cancel", { method: "PUT" });
  const data = await res.json();
  if (data.success) {
    alert("✅ Order Cancelled Successfully");
    document.getElementById("trackBtn").click();
  } else {
    alert(data.message || "Unable to cancel order");
  }
}

loadSite();
loadFeaturedCoupon();
loadDeals();
loadReviews();
const locationInput = document.getElementById("manualLocation");
if (locationInput) {
  locationInput.addEventListener("input", searchLocation);
}
