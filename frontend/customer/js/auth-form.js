async function runAuth(form, action) {
  if (form.getAttribute("aria-busy") === "true") return;
  const email = form.querySelector('input[type="email"]');
  if (!email.reportValidity()) return;
  const buttons = form.querySelectorAll("button");
  form.setAttribute("aria-busy", "true");
  buttons.forEach(button => button.disabled = true);
  try {
    await action();
  } catch {
    alert("Could not complete your request. Check your connection and try again.");
  } finally {
    buttons.forEach(button => button.disabled = false);
    form.removeAttribute("aria-busy");
  }
}

function finishCustomerLogin(user) {
  localStorage.setItem("rupaUser", JSON.stringify(user));
  const checkout = JSON.parse(sessionStorage.getItem("loginCheckout") || "null");
  const home = checkout?.qr && checkout.table ? "/?table=" + encodeURIComponent(checkout.table) : "/";
  window.location.href = home + (sessionStorage.getItem("loginCart") ? "#cartSection" : "");
}
