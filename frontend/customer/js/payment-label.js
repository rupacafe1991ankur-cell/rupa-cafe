function paymentLabel(order, admin = false) {
  const paid = (order.payment_status ?? order.paymentStatus) === "Paid";
  if (order.status === "Cancelled") {
    if (!paid) return "Cancelled";
    return admin ? "Paid · Check refund" : "Paid · Contact the cafe about your refund";
  }
  if (paid) return "Paid";
  return (order.payment_method ?? order.paymentMethod) === "cod" ? "Cash on Delivery" : "Pay at Counter";
}
