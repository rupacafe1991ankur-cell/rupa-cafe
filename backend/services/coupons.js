function couponExpired(expiry) {
  if (!expiry) return false;
  // Date-only offers include the entire last business day in India.
  const end = /^\d{4}-\d{2}-\d{2}$/.test(expiry) ? expiry + "T23:59:59.999+05:30" : expiry;
  return !(Date.parse(end) >= Date.now());
}

module.exports = { couponExpired };
