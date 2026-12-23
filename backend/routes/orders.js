const session = require("../middleware/session");
const router = require("express").Router();
const supabase = require("../../database");
const { adminAuth } = require("../middleware/auth");
const { sendCafeMail, reportMailFailure } = require("../services/mail");
const { couponExpired } = require("../services/coupons");

function dineInLabel(order) {
  if ((order.order_type ?? order.orderType) !== "dinein") return "";
  const table = String(order.table_number ?? order.tableNumber ?? "").trim();
  return table ? `Dine In · Table ${table}` : "Dine In";
}

function emailTableLine(label) {
  const safe = label.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return safe ? `<p>${safe}</p>` : "";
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

// Retry if another checkout changed the balance while we were reading it.
async function changePoints(phone, delta) {
  if (!delta) return true;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await supabase.from("points").select("points")
      .eq("phone", phone).maybeSingle();
    if (error) return false;
    const balance = Number(data?.points || 0);
    if (balance + delta < 0) return false;
    if (!data) {
      const result = await supabase.from("points").insert({phone, points: delta});
      if (result.error?.code === "23505") continue;
      return !result.error;
    }
    const result = await supabase.from("points").update({points: balance + delta})
      .eq("phone", phone).eq("points", balance).select("phone");
    if (result.error) return false;
    if (result.data?.length) return true;
  }
  return false;
}

router.post("/api/order", session.owner, async (req, res) => {
  const items = req.body.items;
  if (!Array.isArray(items) || !items.length || items.length > 150 || items.some(i => !i || !Number.isSafeInteger(i.qty) || i.qty < 1 || i.qty > 1000)) {
    return res.status(400).json({success:false, message:"Invalid cart."});
  }

  const [{data:menu,error:menuError},{data:siteRow,error:siteError},{data:dbCoupons,error:couponError}] = await Promise.all([
    supabase.from("menu").select("id,name,price,available"),
    supabase.from("site_settings").select("data").eq("id",1).single(),
    req.body.coupon ? supabase.from("coupons").select("*") : {data:[]}
  ]);
  if (couponError) return res.status(503).json({success:false,message:"Cannot check coupon. Try again."});

  if (menuError) {
    return res.status(500).json({
      success: false,
      message: "Menu load failed"
    });
  }

  if (siteError || !siteRow?.data) {
    return res.status(503).json({success:false, message:"Cannot verify store availability. Please try again."});
  }
  const site = siteRow.data;

  if (req.body.orderType === "delivery" && site.deliveryEnabled === false) {
    return res.status(400).json({
      success: false,
      message: "Home Delivery is currently unavailable"
    });
  }

  let calculatedTotal = 0;

  for (const cartItem of items) {
    const originalItem = (menu || []).find(
      (m) => Number(m.id) === Number(cartItem.id)
    );

    if (!originalItem || originalItem.available === false) {
      return res.status(400).json({
        success: false,
        message: (cartItem.name || "An item") + " is no longer available. Remove it from the cart before ordering."
      });
    }

    if (cartItem.price != null && Number(cartItem.price) !== Number(originalItem.price)) {
      return res.status(409).json({
        success:false, message:originalItem.name + " now costs ₹" + originalItem.price + ". Refresh the menu and add it again."
      });
    }
    const qty = cartItem.qty;
    cartItem.id = originalItem.id;
    cartItem.price = originalItem.price;
    cartItem.name = originalItem.name;
    calculatedTotal += Number(originalItem.price) * qty;
  }

  const coupons = dbCoupons || [];

  let couponDiscount = 0;
  let appliedCoupon = "";

  if (req.body.coupon) {
    const coupon = coupons.find(
      (c) =>
        String(c.code || "").toUpperCase() === String(req.body.coupon).toUpperCase() &&
        c.active === true
    );

    if (coupon && !couponExpired(coupon.expiry) && calculatedTotal >= Number(coupon.min_order ?? coupon.minOrder ?? 0)) {
      couponDiscount = Math.round(calculatedTotal * Number(coupon.discount || 0) / 100);
      appliedCoupon = coupon.code;
    }
  }

  const {orderType, paymentMethod} = req.body;
  if (!["delivery", "takeaway", "dinein"].includes(orderType) ||
      paymentMethod !== (orderType === "delivery" ? "cod" : "counter")) {
    return res.status(400).json({success:false, message:"Invalid order or payment method."});
  }
  if (site.storeClosed) {
    return res.status(503).json({success:false, message:"Checkout is unavailable."});
  }
  let deliveryCharge = 0;
  if (orderType === "delivery") {
    const distance = getDistanceFromLatLonInKm(29.685183, 77.6743935, Number(req.body.latitude), Number(req.body.longitude));
    if (!Number.isFinite(distance) || distance > 2) {
      return res.status(400).json({success:false, message:"Delivery is limited to 2 km."});
    }
    deliveryCharge = distance <= 1 ? 20 : 30;
  }
  const loyaltyDiscount = Number(req.body.loyaltyDiscount ?? 0);
  const amountDue = calculatedTotal - couponDiscount + deliveryCharge;
  if (!Number.isSafeInteger(loyaltyDiscount) || loyaltyDiscount < 0 ||
      loyaltyDiscount % 10 !== 0 || loyaltyDiscount > amountDue) {
    return res.status(400).json({success:false, message:"Invalid points discount."});
  }
  const total = amountDue - loyaltyDiscount;
  if ((req.body.coupon && !appliedCoupon) ||
      (req.body.total != null && Number(req.body.total) !== total)) {
    return res.status(409).json({success:false, message:"Prices or offers changed. Review your cart before ordering."});
  }

  if (!Number.isFinite(total) || total < 0) return res.status(400).json({success:false,message:"Invalid order total."});
  const order = {
    id: Date.now(),
    tableNumber: orderType === "dinein" ? req.body.tableNumber || "" : "",
    customer: req.body.customer || "",
    phone: req.body.phone || "",
    address: orderType === "delivery" ? req.body.address || "" : "",
    orderType,
    landmark: orderType === "delivery" ? req.body.landmark || "" : "",
    latitude: orderType === "delivery" ? req.body.latitude || "" : "",
    longitude: orderType === "delivery" ? req.body.longitude || "" : "",
    deliveryCharge,
    items,
    total,
    coupon: appliedCoupon,
    couponDiscount,
    loyaltyDiscount,
    paymentMethod,
    paymentStatus: req.body.paymentMethod === "counter" ? "Pay At Counter" : "Pending",
    status: "Pending",
    time: new Date().toLocaleString()
  };

  const pointsUsed = loyaltyDiscount * 10;
  if (pointsUsed && (!order.phone || !await changePoints(order.phone, -pointsUsed))) {
    return res.status(409).json({success:false, message:"Could not redeem points. Refresh your balance."});
  }

  const { error: orderInsertError } = await supabase.from("orders").insert({
    id: order.id,
    table_number: order.tableNumber,
    customer: order.customer,
    phone: order.phone,
    address: order.address,
    order_type: order.orderType,
    landmark: order.landmark,
    latitude: String(order.latitude),
    longitude: String(order.longitude),
    delivery_charge: order.deliveryCharge,
    items: order.items,
    total: order.total,
    coupon: order.coupon,
    coupon_discount: order.couponDiscount,
    loyalty_discount: order.loyaltyDiscount,
    payment_method: order.paymentMethod,
    payment_status: order.paymentStatus,
    status: order.status,
    time: order.time
  });

  if (orderInsertError) {
    if (pointsUsed && !await changePoints(order.phone, pointsUsed)) {
      console.error("Points restoration failed for order", order.id);
      return res.status(500).json({success:false, message:"Order failed. Contact the cafe to restore points for order " + order.id});
    }
    return res.status(500).json({
      success: false,
      message: "Could not save order. Please review your cart and try again."
    });
  }

  if (order.phone && !await changePoints(order.phone, Math.floor(total / 10))) {
    console.error("Could not award points for order", order.id);
  }

  try {
    const { data: user } = await supabase
      .from("users")
      .select("*")
      .eq("phone", order.phone)
      .single();

    if (user && user.email) {
      await sendCafeMail(user.email, `Order #${order.id} Confirmed ☕`, `
          <h2>Order Confirmed</h2>
          ${emailTableLine(dineInLabel(order))}
          ${orderType === "takeaway" ? "<p>Take Away · Pay at the counter when you collect your order.</p>" : ""}
          <p>Order ID: ${order.id}</p>
          ${couponDiscount || loyaltyDiscount ? `<p>Food subtotal: &#8377;${calculatedTotal}</p>
            <p>Coupon discount: &#8377;${couponDiscount}</p>
            <p>Loyalty discount: &#8377;${loyaltyDiscount} (${pointsUsed} points)</p>
            <p>Delivery charge: &#8377;${deliveryCharge}</p>` : ""}
          <p>Total: ₹${order.total}</p>
          <p>Status: ${order.status}</p>
          <p>Thank you for ordering from Rupa Cafe ❤️</p>
        `);
    }
  } catch (err) {
    reportMailFailure("Order confirmation", err);
  }

  res.json({ success: true, order });
});

router.get("/api/orders", adminAuth, async (req, res) => {
  const dashboard = req.query.view === "dashboard";
  const fields = dashboard ? "id,customer,phone,order_type,total,status,payment_method,payment_status" : "*";
  const { data, error } = await supabase.from("orders").select(fields).order("id", { ascending:false });

  if (error) {
    return res.status(500).json({
      success: false,
      message: "Could not complete request."
    });
  }

  if (dashboard) return res.json(data || []);
  res.json((data || []).map(o => ({
    ...o, orderType:o.order_type ?? o.orderType, tableNumber:o.table_number ?? o.tableNumber,
    deliveryCharge:o.delivery_charge ?? o.deliveryCharge, items:Array.isArray(o.items) ? o.items : []
  })));
});

async function emailOrderStatus(order) {
  if (!order.phone) return "skipped";
  const messages = {
    Pending: "Your order is pending review by the cafe.",
    Accepted: "We've accepted your order.",
    Preparing: "Our kitchen is preparing your order.",
    Ready: order.order_type === "takeaway"
      ? "Your order is ready for pickup at the counter."
      : order.order_type === "delivery" ? "Your order is ready for dispatch." : "Your order is ready.",
    "Out For Delivery": "Your order is on its way.",
    Delivered: "Your order has been delivered. Thank you for choosing Rupa Cafe!",
    Cancelled: order.payment_status === "Paid"
      ? "Your order has been cancelled. Please contact the cafe to confirm your refund."
      : "Your order has been cancelled. No payment is due."
  };
  try {
    const {data:user, error} = await supabase.from("users").select("email")
      .eq("phone", order.phone).maybeSingle();
    if (error) throw error;
    if (!user?.email) return "skipped";
    const subject = `Order #${order.id} · ${order.status}`;
    const message = messages[order.status];
    const table = dineInLabel(order);
    await sendCafeMail(user.email, subject,
      `<h2>Rupa Cafe</h2><p>Order #${order.id} &middot; <strong>${order.status}</strong></p>${emailTableLine(table)}<p>${message}</p>`,
      ["Rupa Cafe", subject, table, message].filter(Boolean).join("\n"));
    return "accepted";
  } catch (err) {
    reportMailFailure("Order status", err);
    return "failed";
  }
}

// A manual retry must never repeat the cancellation or its points adjustment.
router.post("/api/orders/:id/cancellation-email", adminAuth, async (req, res) => {
  const {data: order, error} = await supabase.from("orders").select("*")
    .eq("id", req.params.id).maybeSingle();
  if (error) return res.status(503).json({success:false, message:"Could not load order."});
  if (!order || order.status !== "Cancelled") {
    return res.status(409).json({success:false, message:"Choose a cancelled order."});
  }
  const emailStatus = await emailOrderStatus(order);
  if (emailStatus !== "accepted") {
    return res.status(emailStatus === "skipped" ? 422 : 503).json({
      success:false, message:emailStatus === "skipped" ? "Customer email unavailable." : "Email could not be sent."
    });
  }
  res.json({success:true, emailStatus});
});

router.put("/api/orders/:id/status", adminAuth, async (req, res) => {
  if (req.body.status === "Cancelled") return cancelOrder(req.params.id, res, true);
  if (!["Pending","Accepted","Preparing","Ready","Out For Delivery","Delivered","Cancelled"].includes(req.body.status)) {
    return res.status(400).json({success:false, message:"Invalid order status"});
  }
  if (req.body.status === "Out For Delivery") {
    const {data, error} = await supabase.from("orders").select("order_type").eq("id", req.params.id).maybeSingle();
    if (error) return res.status(503).json({success:false, message:"Could not verify order type."});
    if (!data) return res.status(404).json({success:false, message:"Order not found."});
    if (data.order_type !== "delivery") {
      return res.status(400).json({success:false, message:"Only home delivery orders can be dispatched."});
    }
  }
  const { data: updatedOrder, error } = await supabase
    .from("orders")
    .update({
      status: req.body.status
    })
    .eq("id", req.params.id)
    .neq("status", "Cancelled")
    .neq("status", req.body.status)
    .select()
    .maybeSingle();

  if (!error && !updatedOrder) {
    // A retry should succeed without generating another email or notification.
    const current = await supabase.from("orders").select("status").eq("id", req.params.id).maybeSingle();
    if (current.error) return res.status(503).json({success:false, message:"Could not verify order status."});
    if (current.data?.status === req.body.status) return res.json({success:true, unchanged:true});
    return res.status(409).json({success:false, message:"Order unavailable or already cancelled."});
  }

  if (error) {
    return res.status(500).json({
      success: false,
      message: "Could not complete request."
    });
  }

  if (updatedOrder) {
    await supabase.from("notifications").insert({
      id: Date.now(),
      phone: updatedOrder.phone,
      message:
        updatedOrder.status === "Preparing"
          ? "🍳 Your order is being prepared"
          : updatedOrder.status === "Ready"
          ? updatedOrder.order_type === "takeaway" ? "✅ Your Take Away order is ready for pickup at the counter" : "✅ Your order is ready"
          : updatedOrder.status === "Delivered"
          ? "🎉 Order delivered successfully"
          : `📦 Order status: ${updatedOrder.status}`,
      time: new Date().toLocaleString()
    });
  }

  res.json({ success: true, emailStatus: await emailOrderStatus(updatedOrder) });
});

router.put("/api/orders/:id/payment", adminAuth, async (req, res) => {
  const { data, error } = await supabase
    .from("orders")
    .update({
      payment_status: "Paid"
    })
    .eq("id", req.params.id).neq("status", "Cancelled").select("id").maybeSingle();

  if (!error && !data) {
    return res.status(409).json({success:false, message:"Order unavailable or already cancelled."});
  }

  if (error) {
    return res.status(500).json({
      success: false,
      message: "Could not complete request."
    });
  }

  res.json({
    success: true
  });
});

router.delete("/api/orders/:id", adminAuth, async (req, res) => {
  const id = Number(req.params.id);
  const { error } = await supabase.from("orders").delete().eq("id", id).select("id").single();

  if (error) {
    return res.json({
      success: false,
      message: "Could not complete request."
    });
  }

  res.json({
    success: true
  });
});

router.get("/api/order/:id", session.orderOwner, async (req, res) => {
  const { data: order, error } = await supabase
    .from("orders")
    .select("*")
    .eq("id", req.params.id)
    .single();

  if (error || !order) {
    return res.json({
      success: false
    });
  }

  res.json({
    success: true,
    order
  });
});

router.put("/api/order/:id/cancel", session.orderOwner, (req, res) => cancelOrder(req.params.id, res, false));

async function cancelOrder(id, res, admin) {
  const orders = () => supabase.from("orders");
  const {data: order, error} = await orders().select("*").eq("id", id).maybeSingle();
  if (error) return res.status(503).json({success:false, message:"Could not load order."});
  if (!order) return res.status(404).json({success:false, message:"Order not found."});
  if (order.status === "Cancelled") return res.json({success:true, alreadyCancelled:true});
  if (!admin && order.status !== "Pending") {
    return res.status(409).json({success:false, message:"Order can no longer be cancelled."});
  }

  // Only the request that changes the previous status may reverse loyalty.
  const claim = await orders().update({status:"Cancelled"}).eq("id", id)
    .eq("status", order.status).select("id").maybeSingle();
  if (claim.error || !claim.data) {
    return res.status(409).json({success:false, message:"Order changed. Refresh its status."});
  }
  const adjustment = Number(order.loyalty_discount || 0) * 10 - Math.floor(Number(order.total) / 10);
  if (order.phone && !await changePoints(order.phone, adjustment)) {
    const undo = await orders().update({status:order.status}).eq("id", id)
      .eq("status", "Cancelled").select("id").maybeSingle();
    if (undo.error || !undo.data) {
      console.error("Cancellation needs loyalty reconciliation", id);
      return res.status(503).json({success:false, message:"Contact the cafe to verify cancellation and points."});
    }
    return res.status(409).json({success:false, message:"Order not cancelled. Please check the loyalty balance with the cafe."});
  }
  if (order.phone) {
    const notice = await supabase.from("notifications").insert({
      id:Date.now(), phone:order.phone, message:"Order #" + id + " cancelled", time:new Date().toLocaleString()
    });
    if (notice.error) console.error("Cancellation notification failed", id);
  }
  const emailStatus = await emailOrderStatus({...order, status:"Cancelled"});
  res.json({success:true, emailStatus});
}

router.get("/api/my-orders/:phone", session.owner, async (req, res) => {
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("phone", req.params.phone)
    .order("id", { ascending: false });

  if (error) {
    return res.status(503).json({success:false, message:"Order history is unavailable."});
  }

  res.json(data || []);
});

module.exports = router;
