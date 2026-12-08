/* A visible, disposable target for two-computer native desktop acceptance. */
const { app, BrowserWindow } = require("electron");
const { fixtureColors } = require("./native-remote-desktop-pattern.cjs");

const nonce = process.argv.at(-1);
if (!/^[a-f0-9]{24}$/.test(nonce ?? "")) {
  process.stderr.write("Expected a 24-character lowercase hex test nonce.\n");
  process.exit(2);
}

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    width: 800,
    height: 600,
    show: false,
    autoHideMenuBar: true,
    title: `Amble native desktop test ${nonce}`,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const palette = fixtureColors(nonce).map((stage) =>
    stage.map((rgb) => `#${rgb.map((part) => part.toString(16).padStart(2, "0")).join("")}`),
  );
  const background = (stage) =>
    `linear-gradient(to right, ${stage[0]} 0 33.33%, ${stage[1]} 33.33% 66.66%, ${stage[2]} 66.66% 100%)`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><style>html,body{margin:0;width:100%;height:100%;font:20px sans-serif}body{background:${background(palette[0])};color:#fff}header{padding:20px;text-shadow:0 1px 2px #000}</style></head><body><header>Amble native desktop test: ${nonce}<br>Click the center, then type x. Do not enter personal information.</header><script>const colors=${JSON.stringify(palette)};let stage=0;const paint=()=>document.body.style.background='linear-gradient(to right,'+colors[stage][0]+' 0 33.33%,'+colors[stage][1]+' 33.33% 66.66%,'+colors[stage][2]+' 66.66% 100%)';document.body.addEventListener('click',()=>{stage=stage===2?0:1;paint()});window.addEventListener('keydown',(event)=>{if(event.key.toLowerCase()==='x'){stage=2;paint()}else if(event.key.toLowerCase()==='y'){stage=3;paint()}});</script></body></html>`;
  await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  window.center();
  window.show();
  window.focus();
  window.on("closed", () => app.quit());
  const expiry = setTimeout(() => app.quit(), 10 * 60_000);
  expiry.unref();
  return undefined;
});
