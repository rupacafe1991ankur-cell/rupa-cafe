// Keep ten-digit values intact, including test numbers that start with zero.
function mobile(value) {
  const digits = typeof value === "string" ? value.trim() : "";
  return /^0?\d{10}$/.test(digits) ? digits.slice(-10) : "";
}

function variants(phone) {
  return [phone, "0" + phone];
}

module.exports = {mobile, variants};
