const { app, BrowserWindow } = require("electron");
const http = require("http");

const APP_URL = process.env.APP_URL || "http://localhost:3000";

function waitForServer(url, retries = 30, delayMs = 400) {
  return new Promise((resolve, reject) => {
    let attempts = 0;

    function check() {
      attempts += 1;
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });

      req.on("error", () => {
        if (attempts >= retries) {
          reject(new Error(`Server did not start in time at ${url}`));
          return;
        }
        setTimeout(check, delayMs);
      });

      req.setTimeout(1500, () => {
        req.destroy();
      });
    }

    check();
  });
}

async function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  try {
    await waitForServer(APP_URL);
    await win.loadURL(APP_URL);
  } catch (err) {
    console.error("Electron load error:", err.message);
  }
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
