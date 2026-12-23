(() => {
  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("/admin/sw.js", {scope:"/admin/"})
      .catch(() => console.warn("Admin offline page unavailable"));
  }
  if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) return;
  let promptEvent;
  const install = () => document.getElementById("installAdmin");
  window.addEventListener("beforeinstallprompt", event => {
    if (!install()) return;
    event.preventDefault();
    promptEvent = event;
  });
  window.addEventListener("appinstalled", () => {
    document.getElementById("adminInstallBox")?.remove();
  });
  document.addEventListener("DOMContentLoaded", () => {
    const button = install();
    if (!button) return;
    const help = document.getElementById("installHelp");
    button.addEventListener("click", async () => {
      if (promptEvent) {
        const prompt = promptEvent;
        promptEvent = null;
        try {
          await prompt.prompt();
          if ((await prompt.userChoice).outcome === "accepted") return;
        } catch { /* Browser menu instructions remain available. */ }
      }
      help.hidden = !help.hidden;
      button.setAttribute("aria-expanded", String(!help.hidden));
    });
  });
})();
