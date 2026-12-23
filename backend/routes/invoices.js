const session = require("../middleware/session");
const router = require("express").Router();
const supabase = require("../../database");
const { readJSON, siteFile } = require("../../database/preview");

router.get("/api/invoice/:id", session.orderOwner, async (req, res) => {
  const {data: settings} = await supabase.from("site_settings").select("data").eq("id",1).maybeSingle();
  const site = settings?.data || readJSON(siteFile, {});

  const { data: order, error } = await supabase
    .from("orders")
    .select("*")
    .eq("id", req.params.id)
    .single();

  if (error || !order) {
    return res.status(404).send("Order not found");
  }

  const PDFDocument = require("pdfkit");
  const doc = new PDFDocument();
  doc.pipe(res);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename=invoice-${order.id}.pdf`);

  doc.rect(0, 0, 612, 100).fill("#8B0000");
  doc.fillColor("white").fontSize(30).font("Helvetica-Bold").text(String(site.name || "Rupa Cafe").toUpperCase(), 0, 25, { width:612, align: "center", height:38, ellipsis:true });
  doc.fontSize(12).font("Helvetica").text("Premium Dining Experience", 0, 65, { width:612, align: "center" });
  doc.fillColor("black");

  doc.roundedRect(50, 140, 500, 110, 10).stroke("#8B0000");
  doc.fontSize(12).font("Helvetica-Bold").text("CUSTOMER DETAILS", 70, 155);
  doc.font("Helvetica");
  doc.text(`Invoice No : ${order.id}`, 70, 180);
  doc.text(`Customer : ${order.customer}`, 70, 200, {width:460, height:16, ellipsis:true});
  doc.text(`Phone : ${order.phone}`, 70, 220, {width:240, height:16, ellipsis:true});
  doc.text(`Status : ${order.status}`, 320, 180);
  const type = order.orderType || order.order_type || "dinein";
  const typeLabel = {dinein:"Dine In", takeaway:"Take Away", delivery:"Home Delivery"}[type] || type;
  const table = String(order.table_number ?? order.tableNumber ?? "").trim();
  const tableLabel = type === "dinein" && table ? ` · Table ${table}` : "";
  doc.text(`Order Type : ${typeLabel}${tableLabel}`, 320, 155, {width:220, height:16, ellipsis:true});
  doc.text(`Date : ${order.time}`, 320, 220);

  function tableHeader(y) {
    doc.fontSize(12);
    doc.rect(50, y, 500, 30).fill("#8B0000");
    doc.fillColor("white").font("Helvetica-Bold");
    doc.text("ITEM", 60, y + 8);
    doc.text("QTY", 320, y + 8);
    doc.text("PRICE", 400, y + 8);
    doc.text("TOTAL", 480, y + 8);
    doc.fillColor("black");
    return y + 45;
  }
  let y = tableHeader(280);
  let subtotal = 0;

  (order.items || []).forEach((item) => {
    const qty = item.qty || 1;
    const total = Number(item.price) * qty;
    subtotal += total;

    doc.font("Helvetica");
    const height = Math.max(22, Math.ceil(doc.heightOfString(item.name, {width:250})) + 9);
    if (y + height > doc.page.height - 72) {
      doc.addPage();
      y = tableHeader(50);
      doc.font("Helvetica");
    }
    doc.rect(50, y - 5, 500, height).stroke("#dddddd");
    doc.text(item.name, 60, y, {width:250});
    doc.text(String(qty), 320, y);
    doc.text(`Rs ${item.price}`, 400, y);
    doc.text(`Rs ${total}`, 480, y);
    y += height + 3;
  });

  const delivery = Number(order.delivery_charge ?? order.deliveryCharge ?? 0);
  const coupon = Number(order.coupon_discount ?? order.couponDiscount ?? 0);
  const loyalty = Number(order.loyalty_discount ?? order.loyaltyDiscount ?? 0);
  const cancelled = order.status === "Cancelled";
  const breakdown = [`${cancelled ? "Original subtotal" : "Subtotal"}: Rs ${subtotal}`];
  if (delivery) breakdown.push(`Delivery: Rs ${delivery}`);
  if (coupon) breakdown.push(`Coupon ${order.coupon || ""}: -Rs ${coupon}`);
  if (loyalty) breakdown.push(`Loyalty (${loyalty * 10} points): -Rs ${loyalty}`);
  const earned = Math.floor(Number(order.total) / 10);
  if (cancelled) {
    breakdown.push(`Original total: Rs ${order.total}`);
    if (loyalty) breakdown.push(`Points returned: ${loyalty * 10}`);
    if (earned) breakdown.push(`Earned points reversed: ${earned}`);
  } else if (order.status === "Delivered") breakdown.push(`Points earned: ${earned}`);
  const boxHeight = breakdown.length * 18 + 54;
  if (y + boxHeight + 200 > doc.page.height - 72) {
    doc.addPage();
    y = 50;
  }
  y += 20;
  doc.roundedRect(300, y, 250, boxHeight, 8).fillAndStroke("#FFF5E6", "#8B0000");
  doc.fillColor("black").fontSize(12);
  breakdown.forEach((line, i) => doc.text(line, 315, y + 12 + i * 18));
  doc.fontSize(18).font("Helvetica-Bold").fillColor("#8B0000");
  doc.text(cancelled ? "Amount due: Rs 0" : `Total: Rs ${order.total}`, 315, y + boxHeight - 35);
  doc.fillColor("black");
  if (cancelled) {
    doc.font("Helvetica-Bold").fontSize(13).fillColor("#8B0000").text("ORDER CANCELLED", 55, y + 12);
    doc.font("Helvetica").fontSize(11).fillColor("black").text(
      "Original prices and discounts are shown for reference." + (coupon ? " Coupon usage reversed." : ""),
      55, y + 35, {width:220});
  }

  y += boxHeight + 25;
  const paymentMethod = order.paymentMethod || order.payment_method || "Counter";
  const recordedPayment = order.paymentStatus || order.payment_status || "Pending";
  const paid = String(recordedPayment).toLowerCase() === "paid";
  const paymentStatus = cancelled && !paid ? "Unpaid" : recordedPayment;

  doc.fontSize(12).font("Helvetica");
  doc.text(`Payment Method : ${paymentMethod}`, 50, y);

  if (String(paymentStatus).toLowerCase() === "paid") {
    doc.fill("#2ECC71");
  } else {
    doc.fill("#E74C3C");
  }

  doc.roundedRect(420, y - 5, 100, 25, 5).fill();
  doc.fillColor("white").font("Helvetica-Bold").text(String(paymentStatus).toUpperCase(), 420, y + 2, {width:100, align:"center"});
  doc.fillColor("black");

  if (cancelled && paid) {
    doc.fontSize(11).text(`Payment received: Rs ${order.total}. Contact the cafe to confirm the refund.`, 50, y + 25);
  }
  y += 60;
  doc.moveTo(50, y).lineTo(550, y).stroke("#8B0000");
  doc.fontSize(18).font("Helvetica-Bold").fillColor("#8B0000").text("THANK YOU FOR VISITING", 50, y + 20, { align: "center" });
  doc.fontSize(11).fillColor("black").text("Visit Again Soon", { align: "center" });
  doc.text("Rupa Cafe • Deoband • Uttar Pradesh", { align: "center" });
  doc.text("www.rupacafe.in", { align: "center" });
  if (site && site.invoiceFooter) {
    doc.text(site.invoiceFooter, { align: "center" });
  }

  doc.end();
});

module.exports = router;
