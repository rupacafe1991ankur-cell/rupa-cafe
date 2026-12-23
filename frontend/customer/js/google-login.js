(() => {
  const panel = document.getElementById("googlePanel");
  const button = document.getElementById("googleBtn");
  const form = document.getElementById("googleDetails");
  const notice = document.getElementById("googleNotice");
  const phone = document.getElementById("googlePhone");
  const password = document.getElementById("googlePassword");
  let credential, action, busy = false;
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, "0")).join("");

  function reset() {
    credential = action = undefined;
    form.reset();
    form.hidden = true;
    button.hidden = false;
    notice.textContent = "";
  }
  async function submit() {
    if (busy || !credential) return;
    busy = true;
    form.querySelectorAll("button").forEach(b => b.disabled = true);
    notice.textContent = "Checking your account…";
    try {
      const body = {credential, nonce, action};
      if (action === "register") body.phone = phone.value.trim();
      if (action === "link") body.password = password.value;
      const res = await fetch("/api/auth/google", {
        method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)
      });
      const data = await res.json();
      if (data.success) {
        reset();
        finishCustomerLogin(data.user);
        return;
      }
      if (data.step === "link" || data.step === "register") {
        action = data.step;
        const linking = action === "link";
        button.hidden = true;
        form.hidden = false;
        phone.hidden = phone.disabled = linking;
        password.hidden = password.disabled = !linking;
        document.getElementById("googleAccount").textContent = data.email;
        document.getElementById("googlePrompt").textContent = linking
          ? "Enter your café password once to link Google and keep your orders and points."
          : "Add your phone number for orders and loyalty points.";
        document.getElementById("googleContinue").textContent = linking ? "Link Google account" : "Create account";
        notice.textContent = "";
        (linking ? password : phone).focus();
        return;
      }
      if (!action || (res.status === 401 && action !== "link")) reset();
      notice.textContent = data.message || "Please try again.";
    } catch {
      notice.textContent = "Could not sign in. Check your connection or use email login.";
    } finally {
      password.value = "";
      busy = false;
      form.querySelectorAll("button").forEach(b => b.disabled = false);
    }
  }
  form.addEventListener("submit", e => { e.preventDefault(); submit(); });
  document.getElementById("googleCancel").addEventListener("click", reset);
  window.addEventListener("pagehide", reset);
  async function init() {
    const response = await fetch("/api/auth/google/config", {cache:"no-store"});
    if (!response.ok) return;
    const config = await response.json();
    if (!config.enabled) return;
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => {
      if (!window.google?.accounts?.id) return;
      google.accounts.id.initialize({
        client_id:config.clientId, nonce, auto_select:false,
        callback:result => { if (!busy) { credential = result.credential; submit(); } }
      });
      panel.hidden = false;
      google.accounts.id.renderButton(button, {
        type:"standard", theme:"outline", size:"large", text:"continue_with",
        width:Math.min(360, Math.floor(button.clientWidth))
      });
    };
    document.head.appendChild(script);
  }
  init().catch(() => { panel.hidden = true; });
})();
