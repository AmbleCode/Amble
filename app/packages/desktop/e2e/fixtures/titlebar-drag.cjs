const { app, BrowserWindow } = require("electron");

app.setPath("userData", process.argv[2]);
app.whenReady().then(() => {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    frame: false,
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  return window.loadURL("about:blank");
});
app.on("window-all-closed", () => app.quit());
