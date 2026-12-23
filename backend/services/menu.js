function foodDescription(value) {
  const text = typeof value === "string" ? value.trim() : "";
  return /^(undefined|null)$/i.test(text) ? "" : text;
}

function menuItemForDisplay(item) {
  const description = foodDescription(item.description ?? item.desc);
  return {...item, bestSeller:item.best_seller, desc:description, description};
}

module.exports = { foodDescription, menuItemForDisplay };
