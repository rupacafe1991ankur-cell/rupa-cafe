let menu = [];
let filteredCategory = "all";
let cart = [];
let availablePoints = 0;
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
  if (!item || item.available === false) return alert("This item is unavailable.");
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
    const res = await window.cafeStartup?.["hero-slides"] || await fetch("/api/hero-slides");
    if (res.ok === false) return false;
    const json = await res.json();
    if (!json.success || !Array.isArray(json.data) || json.data.length === 0) {
      return false;
    }

    heroSlides = json.data.filter(slide => window.deliveryEnabled ||
      !/\b(?:fast delivery|home delivery|delivery within|order for delivery)\b/i.test([slide.title, slide.subtitle, slide.button_text].join(" ")));
    if (!heroSlides.length) return false;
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

  const hero = document.getElementById("heroSlideImg");
  if (hero && slide.image) {
    const width = window.innerWidth <= 600 ? 800 : 1600;
    hero.src = slide.image.replace(/^(https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/)(?=v\d+\/)/,
      "$1f_auto,q_auto,w_" + width + ",c_limit/");
    hero.alt = slide.title || "Rupa Cafe";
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

function applyAvailability(site) {
  window.storeClosed = site.storeClosed === true;
  window.deliveryEnabled = site.success !== false && !window.storeClosed && site.deliveryEnabled !== false;
  const select = document.getElementById("orderType");
  const option = select?.querySelector('option[value="delivery"]');
  const reset = !window.deliveryEnabled && select?.value === "delivery";
  if (option) option.disabled = option.hidden = !window.deliveryEnabled;
  if (reset) {
    select.value = "dinein";
    select.dispatchEvent(new Event("change"));
  }
  const overlay = document.getElementById("storeClosedOverlay");
  const orderButton = document.getElementById("placeOrderBtn");
  if (orderButton && (window.storeClosed || site.success === false)) orderButton.disabled = true;
  window.syncHeaderUserState?.();
  if (overlay) {
    overlay.style.display = window.storeClosed ? "flex" : "none";
  }
  return reset;
}

async function loadSite() {
  const startup = window.cafeStartup || {};
  const [settings, response] = await Promise.all([
    startup.site || fetch("/api/site"), startup.menu || fetch("/api/menu")
  ]);
  if (!settings || !response) throw new Error("Store unavailable");
  const site = await settings.json();
  applyAvailability(site);
  if (site.success === false) throw new Error("Settings unavailable");
  if (site.name) {
    document.querySelectorAll(".brand-logo").forEach(el => el.textContent = site.name + " ☕");
    document.title = site.name + " • Menu & Ordering";
  }
  loadHeroSlides().then(showHeroFallback);
  delete window.cafeStartup;

  const floatingWhatsapp = document.getElementById("floatingWhatsapp");
  if (floatingWhatsapp && site.whatsapp) {
    const digits = String(site.whatsapp).replace(/\D/g, "");
    floatingWhatsapp.href = site.whatsapp.startsWith("http")
      ? site.whatsapp
      : "https://wa.me/" + (digits.length === 10 ? "91" + digits : digits);
  }

  const offerEl = document.getElementById("offerText");
  const contactEl = document.getElementById("contactText");
  const copyrightEl = document.getElementById("copyrightText");
  if (offerEl && site.offer && !/^no offer available$/i.test(site.offer.trim())) offerEl.innerText = site.offer;
  if (contactEl) contactEl.innerText = site.contact || "";
  if (copyrightEl) copyrightEl.innerText = site.copyright || "© 2026 Rupa Cafe";

  const insta = document.getElementById("instagramLink");
  if (insta && site.instagram) insta.href = site.instagram;

  const fb = document.getElementById("facebookLink");
  if (fb && site.facebook) fb.href = site.facebook;

  const items = await response.json();
  if (!response.ok || !Array.isArray(items)) throw new Error("Menu unavailable");
  menu = items;
  showMenu();
  // Reorder links can reach the cart before the menu above it has a height.
  if (window.location.hash === "#cartSection") {
    document.getElementById("cartSection")?.scrollIntoView({ behavior: "instant" });
  }

  const searchBox = document.getElementById("searchFood");
  if (searchBox) {
    searchBox.addEventListener("input", showMenu);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const orderType = document.getElementById("orderType");
  const phoneInput = document.getElementById("phone");
  if (phoneInput) {
    let pointsTimer;
    phoneInput.addEventListener("input", () => {
      clearTimeout(pointsTimer);
      availablePoints = pointsDiscount = 0;
      renderCart();
      pointsTimer = setTimeout(loadPoints, 180);
    });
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
  const savedCheckout = JSON.parse(sessionStorage.getItem("reorderCheckout") || sessionStorage.getItem("loginCheckout") || "null");
  sessionStorage.removeItem("reorderCheckout");
  sessionStorage.removeItem("loginCheckout");
  if (Array.isArray(savedCheckout?.cart) && savedCheckout.cart.length) {
    cart = savedCheckout.cart;
    renderCart();
  }
  if (!tableFromQR && savedCheckout && orderType) {
    orderType.value = savedCheckout.type === "delivery" && window.deliveryEnabled === false ? "dinein" : savedCheckout.type;
    orderType.dispatchEvent(new Event("change"));
    if (savedCheckout.type === "dinein") document.getElementById("tableNumber").value = savedCheckout.table;
  }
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
    categoryFilters.replaceChildren(...["all", ...categories].map(category => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn";
      button.textContent = category === "all" ? "All" : category;
      button.setAttribute("aria-pressed", String(filteredCategory === category));
      button.onclick = () => filterCategory(category);
      return button;
    }));
  }

  const searchValue = document.getElementById("searchFood")?.value?.trim().toLowerCase() || "";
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
          <img loading="lazy" decoding="async" class="food-img" src="${cafeThumbnail(item.image) || placeholder(item.name)}" alt="${item.name}">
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
    }).join("") || '<p role="status">No dishes found. Try another search or category.</p>';
  }

  const bestSellerList = document.getElementById("bestSellerList");
  if (bestSellerList) {
    bestSellerList.hidden = Boolean(searchValue || filteredCategory !== "all");
    bestSellerList.innerHTML = bestSellerList.hidden ? "" : menu
      .filter(item => item.bestSeller === true || item.bestSeller === "true")
      .map(item => {
        const idx = menu.indexOf(item);
        return `
          <div class="card best-seller-card reveal">
            <img loading="lazy" decoding="async" class="food-img" src="${cafeThumbnail(item.image) || placeholder(item.name)}" alt="${item.name}">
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

}

function filterCategory(category) {
  filteredCategory = category;
  showMenu();
}

function openItem(index) {
  selected = menu[index];
  if (!selected) return;

  document.getElementById("popupImg").alt = selected.name;
  document.getElementById("popupImg").src = selected.image || placeholder(selected.name);
  document.getElementById("popupName").innerText = selected.name;
  document.getElementById("popupCategory").innerText = selected.category || "";
  const description = String(selected.desc || selected.description || "").trim();
  document.getElementById("popupDesc").innerText = /^(undefined|null)$/i.test(description) ? "" : description;
  document.getElementById("popupPrice").innerText = "₹" + selected.price;
  document.getElementById("popupStatus").innerText = selected.available !== false ? "Available" : "Not Available";

  const popupBtn = document.getElementById("popupBtn");
  if (popupBtn) popupBtn.disabled = selected.available === false;

  const recommendations = menu
    .filter(item => item.available !== false && item.id !== selected.id && item.category === selected.category)
    .slice(0, 3);

  const recommendationBox = document.getElementById("recommendations");
  if (recommendationBox) {
    recommendationBox.innerHTML = recommendations.map(item => `
      <div class="card">
        <img loading="lazy" decoding="async" class="food-img" src="${cafeThumbnail(item.image) || placeholder(item.name)}" alt="${item.name}">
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
  if (selected.available === false) {
    box.innerHTML = '<button type="button" class="btn" disabled>Unavailable</button>';
    return;
  }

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
    document.getElementById("userPoints").innerText = availablePoints;
    currentCoupon = null;
    appliedCoupon = "";

    const couponInput = document.getElementById("couponCode");
    if (couponInput) couponInput.value = "";

    if (document.getElementById("subtotal")) document.getElementById("subtotal").innerText = "0";
    if (document.getElementById("summaryDelivery")) document.getElementById("summaryDelivery").innerText = "0";
    if (document.getElementById("summaryDeliveryRow")) document.getElementById("summaryDeliveryRow").style.display = "none";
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
    appliedCoupon = subtotal >= (currentCoupon.minOrder || 0) ? currentCoupon.code : "";
    discount = subtotal >= (currentCoupon.minOrder || 0)
      ? Math.round(subtotal * currentCoupon.discount / 100)
      : 0;
  }

  const orderType = document.getElementById("orderType")?.value || "dinein";
  const delivery = orderType === "delivery"
    ? Number(document.getElementById("deliveryCharge")?.innerText || 0)
    : 0;

  const limit = Math.floor((subtotal + delivery - discount) / 10) * 10;
  pointsDiscount = Math.max(0, Math.min(pointsDiscount, limit));
  document.getElementById("userPoints").innerText = availablePoints - pointsDiscount * 10;
  document.getElementById("pointsDiscount").innerText = "Points Discount " + "\u20b9" + pointsDiscount;
  const deliveryRow = document.getElementById("summaryDeliveryRow");
  if (deliveryRow) {
    deliveryRow.style.display = orderType === "delivery" ? "block" : "none";
  }

  if (document.getElementById("subtotal")) document.getElementById("subtotal").innerText = subtotal;
  if (document.getElementById("discountAmount")) document.getElementById("discountAmount").innerText = discount;
  if (document.getElementById("summaryPointsDiscount")) document.getElementById("summaryPointsDiscount").innerText = pointsDiscount;
  const couponStatus = document.getElementById("discountText");
  if (couponStatus) {
    couponStatus.innerText = currentCoupon && !appliedCoupon
      ? `${currentCoupon.code} not applied. Add ₹${currentCoupon.minOrder - subtotal} more in food to reach ₹${currentCoupon.minOrder}.`
      : appliedCoupon ? `${appliedCoupon} applied · ₹${discount} off` : "Discount ₹0";
  }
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

  renderCart();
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
  if (coupon.expired) {
    alert("Coupon expired");
    return;
  }
  if (!coupon.active) {
    alert("Coupon is inactive");
    return;
  }

  const currentSubtotal = cart.reduce((sum, item) => sum + Number(item.price) * item.qty, 0);
  if (currentSubtotal < (coupon.minOrder || 0)) {
    alert(`Minimum food subtotal ₹${coupon.minOrder}. Add ₹${coupon.minOrder - currentSubtotal} more and apply again.`);
    return;
  }

  currentCoupon = coupon;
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
    clearTimeout(locationTimer);
    document.getElementById("manualLocation").value = "Current location (" + lat + ", " + lng + ")";
    document.getElementById("locationSuggestions").style.display = "none";
    document.getElementById("latitude").value = lat;
    document.getElementById("longitude").value = lng;
    document.getElementById("mapLink").innerHTML = `<a target="_blank" rel="noopener" href="https://maps.google.com/?q=${lat},${lng}">View Selected Location</a>`;
    calculateDelivery(lat, lng);
  }, () => alert("Could not get your location. Search for a delivery address instead."));
}

function calculateDelivery(lat, lng) {
  const distance = getDistanceFromLatLonInKm(cafeLat, cafeLng, lat, lng);
  let charge = 0;
  if (distance <= 1) {
    charge = 20;
  } else if (distance <= 2) {
    charge = 30;
  } else {
    document.getElementById("latitude").value = "";
    document.getElementById("longitude").value = "";
    document.getElementById("deliveryCharge").innerText = 0;
    document.getElementById("mapLink").textContent = "";
    document.getElementById("manualLocation").value = "";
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

function resetOrderForm() {
  cart = [];
  appliedCoupon = "";
  currentCoupon = null;
  discount = 0;
  pointsDiscount = 0;
  availablePoints = 0;
  renderCart();

  document.getElementById("customer").value = "";
  document.getElementById("phone").value = "";
  document.getElementById("address").value = "";
  clearTimeout(locationTimer);
  document.getElementById("manualLocation").value = "";
  document.getElementById("locationSuggestions").style.display = "none";
  if (document.getElementById("tableNumber")) document.getElementById("tableNumber").value = "";
  if (document.getElementById("landmark")) document.getElementById("landmark").value = "";
  if (document.getElementById("latitude")) document.getElementById("latitude").value = "";
  if (document.getElementById("longitude")) document.getElementById("longitude").value = "";
  if (document.getElementById("deliveryCharge")) document.getElementById("deliveryCharge").innerText = "0";
  if (document.getElementById("mapLink")) document.getElementById("mapLink").innerHTML = "";
}

async function placeOrder() {
  const button = document.getElementById("placeOrderBtn");
  if (button.disabled) return;
  button.disabled = true;
  try {
    await submitOrder();
  } catch {
    alert("Could not confirm the order. Check My Orders before trying again.");
  } finally {
    button.disabled = window.storeClosed === true;
  }
}

async function submitOrder() {
  const site = await fetch("/api/site").then(r => r.json());
  const resetDelivery = applyAvailability(site);
  if (site.success === false) {
    alert("Cannot verify store availability. Please try again.");
    return;
  }
  if (resetDelivery && !site.storeClosed) {
    alert("Home delivery is unavailable. Please choose Dine In or Take Away.");
    return;
  }
  if (site.storeClosed) {
    alert("🚫 Store Closed. Come Back Tomorrow.");
    return;
  }

  const user = JSON.parse(localStorage.getItem("rupaUser") || "null");
  if (!user) {
    if (confirm("You need to login before placing an order. Login now?")) {
      saveLoginCheckout();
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
    alert(!cart.length ? "Add a dish before checking out." : "Enter your name and phone number.");
    return;
  }
  if (!/^0?\d{10}$/.test(phoneVal)) {
    alert("Enter 10 digits, optionally prefixed with 0.");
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
      tableNumber: orderTypeVal === "dinein" ? tableNumberVal : "",
      customer: customerVal,
      phone: phoneVal,
      address: orderTypeVal === "delivery" ? fullAddress : "",
      orderType: orderTypeVal,
      landmark: orderTypeVal === "delivery" ? landmarkVal : "",
      latitude: orderTypeVal === "delivery" ? latitudeVal : "",
      longitude: orderTypeVal === "delivery" ? longitudeVal : "",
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
  if (res.status === 401) {
    saveLoginCheckout();
    localStorage.removeItem("rupaUser");
    location.href="/login.html";
    return;
  }
  if (!data.success) {
    alert(data.message || "Order failed");
    return;
  }

  localStorage.setItem("lastOrderId", data.order.id);
  sessionStorage.removeItem("orderTable");
  if (data.order.orderType === "dinein" && data.order.tableNumber) {
    sessionStorage.setItem("orderTable", JSON.stringify({
      id:String(data.order.id), table:data.order.tableNumber
    }));
  }
  const chat = document.getElementById("floatingWhatsapp");
  sessionStorage.removeItem("orderChat");
  if (chat?.href) {
    try {
      const target = new URL(chat.href);
      if (target.protocol === "https:" && ["wa.me","api.whatsapp.com","www.whatsapp.com"].includes(target.hostname)) {
        target.searchParams.set("text", "Hello, I am asking about Rupa Cafe order #" + data.order.id);
        sessionStorage.setItem("orderChat", target.href);
      }
    } catch { /* A missing contact link must not interrupt order confirmation. */ }
  }
  resetOrderForm();
  alert("Order Placed Successfully.");
  window.location.href = "/order-success.html";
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
    if (data.order.order_type === "delivery" || currentStatus === "Out For Delivery") statuses.splice(4, 0, "Out For Delivery");
    let html = '<div class="tracking-bar">';
    statuses.forEach(status => {
      const active = statuses.indexOf(status) <= statuses.indexOf(currentStatus);
      html += `<div class="step ${active ? "active" : ""}">${status}</div>`;
    });
    html += `</div><h3>Order #${data.order.id}</h3><p>Current Status: <b>${currentStatus}</b></p>`;
    const payment = paymentLabel(data.order);
    html += `<p>Payment: <b>${payment}</b></p>`;
    if (data.order.status === "Pending") {
      html += `<button type="button" class="btn cancel-order-btn" onclick="cancelOrder('${data.order.id}')">❌ Cancel Order</button>`;
    }
    document.getElementById("trackResult").innerHTML = html;
    if (data.order.order_type === "dinein" && data.order.table_number) {
      const table = document.createElement("p");
      table.textContent = "Dine In · Table " + data.order.table_number;
      document.getElementById("trackResult").prepend(table);
    }
  });
});

async function submitReview() {
  const name = document.getElementById("reviewName").value.trim();
  const rating = document.getElementById("reviewRating").value;
  const box = document.getElementById("reviewTextBox");
  const review = box.value.trim();
  const button = document.getElementById("reviewSubmit");
  const feedback = document.getElementById("reviewFeedback");
  if (button.disabled) return;
  if (!name || !review) {
    feedback.textContent = "Enter your name and review.";
    return;
  }
  button.disabled = true;
  feedback.textContent = "Sending review…";
  try {
    const res = await fetch("/api/reviews", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, rating, review })
    });
    if (!res.ok || !(await res.json()).success) throw new Error();
    feedback.textContent = "Thank you! Your review is waiting for approval.";
    document.getElementById("reviewName").value = "";
    box.value = "";
  } catch {
    feedback.textContent = "Could not send your review. Please try again.";
  } finally {
    button.disabled = false;
  }
}

async function loadReviews() {
  const reviews = await fetch("/api/reviews").then(r => r.json());
  const box = document.getElementById("reviewsList");
  if (!box || !Array.isArray(reviews)) return;

  box.replaceChildren(...reviews.filter(r => r.approved === true).map(r => {
    const card = document.createElement("article");
    card.className = "card";
    for (const [tag, value] of [["strong", r.rating], ["p", r.review], ["small", [r.name,r.time].filter(Boolean).join(" · ")]]) {
      const line = document.createElement(tag);
      line.textContent = value;
      card.append(line);
    }
    return card;
  }));
}

function toggleMenu() {
  const nav = document.querySelector(".nav");
  const header = document.querySelector(".header");
  if (!nav) return;
  if (header) header.classList.remove("header-hidden");
  nav.classList.toggle("show");
}

async function loadPoints() {
  const phone = document.getElementById("phone");
  const value = phone.value.trim();
  availablePoints = pointsDiscount = 0;
  renderCart();
  if (!/^0?\d{10}$/.test(value)) return;
  try {
    const response = await fetch("/api/points/" + encodeURIComponent(value));
    const data = await response.json();
    if (phone.value.trim() !== value || !response.ok) return;
    availablePoints = Number(data.points) || 0;
    renderCart();
  } catch {
    console.warn("Points unavailable");
  }
}

function redeemPoints() {
  if (availablePoints < 100) return alert("Minimum 100 points required");
  if (!cart.length) return alert("Add items before redeeming points.");
  pointsDiscount = Math.floor(availablePoints / 100) * 10;
  renderCart();
  if (!pointsDiscount) return alert("Order amount is too low to redeem points.");
  alert("Points discount applied to your cart.");
}

document.addEventListener("DOMContentLoaded", () => {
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

function saveLoginCheckout() {
  if (cart.length) sessionStorage.setItem("loginCart", JSON.stringify(cart));
  const type = document.getElementById("orderType").value;
  const table = document.getElementById("tableNumber");
  sessionStorage.setItem("loginCheckout", JSON.stringify({
    type, table: type === "dinein" ? table.value.trim() : "",
    qr: type === "dinein" && table.readOnly
  }));
}
document.getElementById("navLoginLink")?.addEventListener("click", saveLoginCheckout);

const loginCart = JSON.parse(sessionStorage.getItem("loginCart") || "null");
if (Array.isArray(loginCart) && loginCart.length) {
  cart = loginCart;
  renderCart();
  sessionStorage.removeItem("loginCart");
}

function logoutUser() {
  fetch("/api/customer-logout",{method:"POST",keepalive:true});
  localStorage.removeItem("rupaUser");
  alert("Logged Out");
  window.location.reload();
}

async function addFavorite(itemId) {
  const user = JSON.parse(localStorage.getItem("rupaUser") || "null");
  if (!user) {
    alert("Please login first");
    saveLoginCheckout();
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

function checkoutOffers(coupons) {
  const active = (Array.isArray(coupons) ? coupons : []).filter(c => c.active && !c.expired);
  const [featured, ...others] = active;
  return { featured, others };
}

function offerCard(coupon, featured = false) {
  const card = document.createElement("div");
  if (!featured) card.className = "card";
  const title = document.createElement(featured ? "h2" : "h3");
  title.textContent = (featured ? "🔥 " : "🎟 ") + coupon.code;
  const discount = document.createElement("p");
  discount.textContent = coupon.discount + "% OFF";
  const minimum = document.createElement("p");
  minimum.textContent = "Minimum Order ₹" + (coupon.minOrder || 0);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn";
  button.textContent = "🎟 Apply Coupon";
  button.onclick = () => applyDealCoupon(coupon.code);
  card.append(title, discount, minimum, button);
  return card;
}

async function loadDeals() {
  const primary = document.getElementById("featuredCoupon");
  const list = document.getElementById("couponDeals");
  if (!primary || !list) return;
  try {
    const response = await fetch("/api/coupons");
    if (!response.ok) throw new Error();
    const { featured, others } = checkoutOffers(await response.json());
    primary.replaceChildren(...(featured ? [offerCard(featured, true)] : []));
    list.replaceChildren(...others.map(c => offerCard(c)));
  } catch {
    primary.textContent = "Offers unavailable. Please try again later.";
    list.replaceChildren();
  }
}

function applyDealCoupon(code) {
  const couponInput = document.getElementById("couponCode");
  if (!couponInput) return;
  couponInput.value = code;
  applyCoupon();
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
  if (!window.deliveryEnabled) return alert("Home delivery is currently unavailable.");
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
  document.getElementById("couponPopupList").innerHTML = (Array.isArray(coupons) ? coupons : []).filter(c => c.active).map(c => `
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
  document.getElementById("latitude").value = "";
  document.getElementById("longitude").value = "";
  document.getElementById("deliveryCharge").innerText = "0";
  document.getElementById("mapLink").textContent = "";
  document.getElementById("locationSuggestions").style.display = "none";
  renderCart();
  clearTimeout(locationTimer);
  locationTimer = setTimeout(async () => {
    const query = document.getElementById("manualLocation").value.trim();
    const box = document.getElementById("locationSuggestions");
    if (query.length < 3) {
      if (box) box.style.display = "none";
      return;
    }

    let results;
    const coords = query.match(/^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/);
    if (coords) {
      const [, lat, lon] = coords;
      results = Math.abs(Number(lat)) <= 90 && Math.abs(Number(lon)) <= 180
        ? [{ display_name: "Use pin " + lat + ", " + lon, lat, lon }] : [];
    } else {
      try {
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}`);
        results = await response.json();
        if (!response.ok || !Array.isArray(results)) throw new Error();
      } catch {
        if (box && document.getElementById("manualLocation").value.trim() === query) {
          box.textContent = "Search unavailable. Use your current location or paste map coordinates.";
          box.style.display = "block";
        }
        return;
      }
    }
    if (!box || document.getElementById("manualLocation").value.trim() !== query) return;
    box.replaceChildren(...results.slice(0, 5).map(place => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "location-item";
      row.textContent = place.display_name;
      row.onclick = () => selectLocation(place.display_name, place.lat, place.lon);
      return row;
    }));
    if (!results.length) box.textContent = "No matching address. Try a nearby landmark.";
    box.style.display = "block";
  }, 400);
}

function selectLocation(address, lat, lon) {
  document.getElementById("manualLocation").value = address;
  document.getElementById("locationSuggestions").style.display = "none";
  document.getElementById("latitude").value = lat;
  document.getElementById("longitude").value = lon;
  document.getElementById("mapLink").textContent = "📍 " + address;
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
    await loadPoints();
    document.getElementById("trackBtn").click();
  } else {
    alert(data.message || "Unable to cancel order");
  }
}

document.addEventListener("error", event => {
  const img = event.target;
  if (img instanceof HTMLImageElement && img.getAttribute("src") !== "/images/no-image.svg") {
    img.src = img.src.includes("/rupa-cafe/chap-lollypop-1783622292236.")
      ? "/images/chap-lollypop.jpg" : "/images/no-image.svg";
  }
}, true);
document.addEventListener("keydown", event => {
  if (event.key === "Escape") { closePopup(); closeCouponPopup(); }
});
function showHeroFallback() {
  const hero = document.getElementById("heroSlideImg");
  if (hero && !hero.getAttribute("src")) hero.src = hero.dataset.fallback;
}
setTimeout(showHeroFallback, 2500);
loadSite().catch(() => {
  showHeroFallback();
  document.getElementById("menuList").innerHTML = '<p role="alert">Menu unavailable. <a href="">Reload the page</a> to try again.</p>';
});
loadDeals();
loadReviews();
const locationInput = document.getElementById("manualLocation");
if (locationInput) {
  locationInput.addEventListener("input", searchLocation);
}
