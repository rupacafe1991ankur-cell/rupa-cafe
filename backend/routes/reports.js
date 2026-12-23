const router = require("express").Router();
const supabase = require("../../database");
const { adminAuth } = require("../middleware/auth");
const { couponExpired } = require("../services/coupons");

router.get("/api/dashboard-stats", adminAuth, async (req, res) => {
  const { data: orders } = await supabase.from("orders").select("status,total");
  const { data: points } = await supabase.from("points").select("*");

  const totalRevenue = (orders || []).filter(o => o.status !== "Cancelled").reduce((sum, o) => sum + Number(o.total || 0), 0);
  const totalCustomers = (points || []).length;
  const totalPointsIssued = (points || []).reduce((sum, p) => sum + Number(p.points || 0), 0);

  let topCustomer = "-";
  let maxPoints = 0;

  (points || []).forEach((p) => {
    if (p.points > maxPoints) {
      maxPoints = p.points;
      topCustomer = p.phone;
    }
  });

  res.json({
    totalRevenue,
    totalCustomers,
    totalPointsIssued,
    topCustomer
  });
});

router.get("/api/download-report", adminAuth, async (req, res) => {
  try {
    const period = String(req.query.period || "all").toLowerCase();
    const fromParam = req.query.from ? new Date(req.query.from + "T00:00:00") : null;
    const toParam = req.query.to ? new Date(req.query.to + "T23:59:59.999") : null;

    const { data: allOrders, error: ordersError } = await supabase
      .from("orders")
      .select("*")
      .order("id", { ascending: false });

    if (ordersError) throw ordersError;
    if (!["today","weekly","monthly","custom","all"].includes(period) ||
        (period === "custom" && !(fromParam && toParam && fromParam <= toParam))) {
      return res.status(400).json({success:false, message:"Invalid report date range"});
    }
    const now = new Date();
    let startDate = null;
    let endDate = now;
    let periodLabel = "All Time";

    if (period === "today") {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
      periodLabel = "Today (" + now.toLocaleDateString("en-IN") + ")";
    } else if (period === "weekly") {
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      periodLabel = "Last 7 Days (Weekly)";
    } else if (period === "monthly") {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
      periodLabel = "This Month (" + now.toLocaleString("en-IN", { month: "long", year: "numeric" }) + ")";
    } else if (period === "custom" && fromParam && toParam && !isNaN(fromParam) && !isNaN(toParam)) {
      startDate = fromParam;
      endDate = toParam;
      periodLabel = `${req.query.from} to ${req.query.to}`;
    }

    const orders = (allOrders || []).filter((order) => {
      if (!startDate) return true;
      const ts = Number(order.id);
      const orderDate = !isNaN(ts) && ts > 1000000000000 ? new Date(ts) : new Date(order.time);
      if (isNaN(orderDate.getTime())) return false;
      return orderDate >= startDate && orderDate <= endDate;
    });

    const ExcelJS = require("exceljs");
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Rupa Cafe Admin";
    workbook.created = new Date();

    // 1. Summary Sheet
    const summarySheet = workbook.addWorksheet("Summary");
    const validOrders = orders.filter((o) => o.status !== "Cancelled");
    const totalRev = validOrders.reduce((s, o) => s + Number(o.total || 0), 0);
    const paidOrders = validOrders.filter((o) => (o.payment_status || o.paymentStatus) === "Paid");
    const paidRev = paidOrders.reduce((s, o) => s + Number(o.total || 0), 0);
    const pendingRev = totalRev - paidRev;

    summarySheet.columns = [
      { header: "Metric", key: "metric", width: 28 },
      { header: "Value", key: "value", width: 32 }
    ];
    summarySheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    summarySheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD71920" } };

    summarySheet.addRow({ metric: "Report Period", value: periodLabel });
    summarySheet.addRow({ metric: "Generated On", value: new Date().toLocaleString("en-IN") });
    summarySheet.addRow({ metric: "Total Orders", value: orders.length });
    summarySheet.addRow({ metric: "Completed / Active Orders", value: validOrders.length });
    summarySheet.addRow({ metric: "Cancelled Orders", value: orders.length - validOrders.length });
    summarySheet.addRow({ metric: "Paid Orders", value: paidOrders.length });
    summarySheet.addRow({ metric: "Total Revenue (INR)", value: totalRev });
    summarySheet.addRow({ metric: "Collected Revenue (INR)", value: paidRev });
    summarySheet.addRow({ metric: "Pending / Counter Revenue (INR)", value: pendingRev });
    const sumDiscount = field => validOrders.reduce((sum,o) => sum + Number(o[field] || 0), 0);
    const couponSavings = sumDiscount("coupon_discount");
    const loyaltySavings = sumDiscount("loyalty_discount");
    summarySheet.addRow({metric:"Coupon Discount (INR)",value:couponSavings});
    summarySheet.addRow({metric:"Loyalty Discount (INR)",value:loyaltySavings});
    summarySheet.addRow({metric:"Points Redeemed",value:loyaltySavings * 10});
    const couponUses = new Map();
    for (const order of validOrders) {
      if (order.coupon) couponUses.set(order.coupon, (couponUses.get(order.coupon) || 0) + 1);
    }
    summarySheet.addRow({metric:"Coupon Uses",value:validOrders.filter(o => o.coupon).length});

    // 2. Orders Sheet
    const sheet = workbook.addWorksheet("Orders");
    sheet.columns = [
      { header: "Order ID", key: "id", width: 18 },
      { header: "Customer", key: "customer", width: 22 },
      { header: "Phone", key: "phone", width: 16 },
      { header: "Order Type", key: "orderType", width: 14 },
      { header: "Items", key: "items", width: 36 },
      { header: "Order Total (₹)", key: "total", width: 18 },
      { header: "Coupon", key: "coupon", width: 14 },
      { header: "Status", key: "status", width: 15 },
      { header: "Payment Method", key: "paymentMethod", width: 18 },
      { header: "Payment Status", key: "paymentStatus", width: 26 },
      { header: "Date & Time", key: "time", width: 24 },
      { header: "Coupon Discount (INR)", key: "couponSavings", width: 24 },
      { header: "Loyalty Discount (INR)", key: "loyaltySavings", width: 24 },
      { header: "Points Redeemed", key: "pointsUsed", width: 20 },
      { header: "Net Sales (INR)", key: "netSales", width: 18 },
      { header: "Food Subtotal (INR)", key: "foodSubtotal", width: 22 },
      { header: "Delivery Charge (INR)", key: "deliveryCharge", width: 24 }
    ];
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F242D" } };

    orders.forEach((order) => {
      const items = Array.isArray(order.items) ? order.items : [];
      const itemsText = items.map(i =>
        `${i.name} x${i.qty || 1}` + (i.price != null ? ` @ ₹${i.price}` : "")
      ).join(", ");
      const cancelled = order.status === "Cancelled";
      const loyaltyDiscount = cancelled ? 0 : Number(order.loyalty_discount || 0);
      sheet.addRow({
        id: order.id,
        customer: order.customer || "Walk-in",
        phone: order.phone || "-",
        orderType: String(order.order_type || order.orderType || "dinein").toUpperCase(),
        items: itemsText,
        foodSubtotal: items.length && items.every(i => i.price != null)
          ? items.reduce((sum,i) => sum + Number(i.price) * Number(i.qty || 1), 0) : null,
        deliveryCharge: Number(order.delivery_charge ?? order.deliveryCharge ?? 0),
        total: Number(order.total || 0),
        coupon: order.coupon || "-",
        status: order.status || "Pending",
        paymentMethod: order.payment_method || order.paymentMethod || "-",
        paymentStatus: cancelled
          ? ((order.payment_status || order.paymentStatus) === "Paid" ? "Paid - Check refund" : "Cancelled")
          : order.payment_status || order.paymentStatus || "Pending",
        couponSavings: cancelled ? 0 : Number(order.coupon_discount || 0),
        loyaltySavings: loyaltyDiscount,
        pointsUsed: loyaltyDiscount * 10,
        netSales: cancelled ? 0 : Number(order.total || 0),
        time: order.time || ""
      });
    });

    // 3. Loyalty Sheet
    const loyaltySheet = workbook.addWorksheet("Loyalty");
    loyaltySheet.columns = [
      { header: "Phone", key: "phone", width: 20 },
      { header: "Points", key: "points", width: 15 }
    ];
    loyaltySheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    loyaltySheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF15803D" } };

    const { data: points, error: pointsError } = await supabase.from("points").select("*");
    if (pointsError) throw pointsError;
    (points || []).forEach((p) => {
      loyaltySheet.addRow({ phone: p.phone, points: p.points });
    });

    // 4. Coupons Sheet
    const couponSheet = workbook.addWorksheet("Coupons");
    couponSheet.columns = [
      { header: "Code", key: "code", width: 18 },
      { header: "Discount (%)", key: "discount", width: 15 },
      { header: "Active", key: "active", width: 12 },
      { header: "Uses in Period", key: "uses", width: 18 }
    ];
    couponSheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    couponSheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFB45309" } };

    const { data: couponList, error: couponError } = await supabase.from("coupons").select("*");
    if (couponError) throw couponError;
    couponList.forEach((c) => {
      couponSheet.addRow({ code: c.code, discount: c.discount, active: c.active && !couponExpired(c.expiry) ? "Yes" : "No", uses:couponUses.get(c.code) || 0 });
      couponUses.delete(c.code);
    });
    for (const [code, uses] of couponUses) {
      couponSheet.addRow({code, active:"Removed", uses});
    }

    const safeFilePeriod = period === "custom" ? `${req.query.from}-to-${req.query.to}` : period;
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="rupa-cafe-${safeFilePeriod}-report.xlsx"`
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error("Report Generation Error:", err);
    res.status(500).json({ success: false, message: "Failed to generate Excel report" });
  }
});
router.get("/api/coupon-analytics", adminAuth, async (req, res) => {
  const { data: orders, error } = await supabase.from("orders").select("coupon").neq("status","Cancelled");
  if (error) {
    return res.status(503).json({success:false, message:"Coupon usage is unavailable"});
  }

  const usage = Object.create(null);
  (orders || []).forEach((order) => {
    if (order.coupon) {
      usage[order.coupon] = (usage[order.coupon] || 0) + 1;
    }
  });

  res.json(usage);
});

module.exports = router;
