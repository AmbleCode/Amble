const { app, BrowserWindow } = require("electron");

app.setPath("userData", process.argv[2]);
app.whenReady().then(() => {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    frame: false,
    show: false,
    webPreferences: {
      webviewTag: true,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  window.webContents.on("will-attach-webview", (event, _preferences, { src }) => {
    if (src !== "about:blank") event.preventDefault();
  });
  return window.loadURL("about:blank");
});
app.on("window-all-closed", () => app.quit());
