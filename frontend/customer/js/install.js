(() => {
  if (window.isSecureContext && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js", {scope:"/"})
      .catch(() => console.warn("Customer offline page unavailable"));
  }

  const standalone = matchMedia("(display-mode: standalone)");
  const box = document.getElementById("customerInstall");
  if (!box || navigator.standalone || standalone.matches) return;
  const install = box.querySelector("button");
  const help = document.getElementById("customerInstallHelp");
  let pending;
  box.hidden = false;
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    pending = event;
  });
  window.addEventListener("appinstalled", () => {
    pending = null;
    box.hidden = true;
  });
  install.addEventListener("click", async () => {
    if (pending) {
      const event = pending;
      pending = null;
      try {
        await event.prompt();
        if ((await event.userChoice).outcome === "accepted") box.hidden = true;
        return;
      } catch { /* Show manual steps when installation is unavailable. */ }
    }
    help.hidden = !help.hidden;
    install.setAttribute("aria-expanded", String(!help.hidden));
  });
})();
