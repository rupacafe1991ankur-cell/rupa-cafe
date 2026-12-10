const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema(
  {
    tableNumber: { type: String, default: "" },
    customer: { type: String, required: true },
    phone: { type: String, required: true },
    address: { type: String, default: "" },
    orderType: {
      type: String,
      enum: ["dinein", "takeaway", "delivery"],
      default: "dinein"
    },
    landmark: { type: String, default: "" },
    latitude: { type: String, default: "" },
    longitude: { type: String, default: "" },
    deliveryCharge: { type: Number, default: 0 },
    items: [
      {
        id: mongoose.Schema.Types.Mixed,
        name: { type: String, required: true },
        qty: { type: Number, required: true, default: 1 },
        price: { type: Number, required: true, default: 0 }
      }
    ],
    subtotal: { type: Number, default: 0 },
    coupon: { type: String, default: "" },
    couponDiscount: { type: Number, default: 0 },
    loyaltyDiscount: { type: Number, default: 0 },
    total: { type: Number, required: true, default: 0 },
    paymentMethod: { type: String, default: "counter" },
    paymentStatus: { type: String, default: "Pending" },
    time: { type: String, default: "" },
    status: {
      type: String,
      default: "Pending"
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("Order", orderSchema);
