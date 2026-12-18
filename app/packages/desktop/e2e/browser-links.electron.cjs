// Real Chromium check of links opened from an Amble browser tab, against a local page that mimics
// a console's "View on Play" link. Needs compiled output:
//   npx tsc -p tsconfig.json && npx electron e2e/browser-links.electron.cjs
// It uses a throwaway profile, a loopback server and no Amble host or daemon.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { app, BrowserWindow, session } = require("electron");

const webviews = require("../dist/features/browser-access/browser-webviews/index.js");
const links = require("../dist/features/browser-access/browser-webviews/link-requests.js");
const attached = require("../dist/features/browser-access/browser-webviews/attached-registration.js");

const PARTITION = "persist:paseo-browser";
const STORE = "/store/apps/details?id=com.example.app";
const userData = fs.mkdtempSync(path.join(os.tmpdir(), "amble-browser-links-"));
app.setPath("userData", userData);

const consolePage = `<!doctype html><title>console</title>
<style>a,button{display:block;height:30px;margin:4px;width:260px}</style>
<a id="view" target="_blank" href="${STORE}">View on Play</a>
<button id="script" onclick="window.open('${STORE}')">window.open</button>
<button id="noopener" onclick="window.open('${STORE}', '_blank', 'noopener,noreferrer')">noopener</button>
<a id="market" target="_blank" href="market://details?id=com.example.app">market new window</a>
<button id="oauth" onclick="window.open('/popup', 'oauth', 'width=300,height=300')">sign in</button>
<script>addEventListener("message", (event) => { document.title = event.data; });</script>`;
const popupPage = `<!doctype html><script>
window.opener.postMessage("signed-in", location.origin); window.close();</script>`;

async function until(check, label) {
  const deadline = Date.now() + 10_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`Timed out: ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 500));

const JS_CODE_STRING_ESCAPES = {
  "<": "\\u003C",
  ">": "\\u003E",
  "/": "\\u002F",
  "\u2028": "\\u2028",
  "\u2029": "\\u2029",
};

function jsCodeString(value) {
  return JSON.stringify(value).replace(
    /[<>/\u2028\u2029]/g,
    (character) => JS_CODE_STRING_ESCAPES[character] ?? character,
  );
}

async function main() {
  await app.whenReady();
  const server = http.createServer((request, response) => {
    response.setHeader("content-type", "text/html");
    if (request.url === "/console") return response.end(consolePage);
    if (request.url === "/popup") return response.end(popupPage);
    if (request.url === "/host") {
      return response.end(
        `<webview allowpopups partition="${PARTITION}" src="/console" style="width:600px;height:500px"></webview>`,
      );
    }
    return response.end("<title>store</title>store listing");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const win = new BrowserWindow({
    width: 700,
    height: 600,
    webPreferences: { webviewTag: true, sandbox: true },
  });
  const requests = [];
  const pending = new webviews.PendingBrowserWindowOpenRequests();
  const profileSession = session.fromPartition(PARTITION);
  const host = {
    sessions: {
      profileForSession: () => null,
      defaultSession: () => profileSession,
      isProxiedSession: () => false,
    },
    pending,
    getBrowserId: webviews.getPaseoBrowserIdForWebContents,
    send: (request) => requests.push(request),
    popupOptions: (openerSession) => ({
      show: false,
      webPreferences: webviews.buildBrowserPopupWebPreferences(openerSession),
    }),
    preparePopup: () => {},
  };
  let guest = null;
  win.webContents.on("did-attach-webview", (_event, contents) => {
    guest = contents;
    links.installBrowserWindowOpenHandler({
      contents,
      sourceContents: contents,
      host,
    });
    webviews.registerBrowserWebviewNavigationGuards(contents);
  });
  await win.loadURL(`${origin}/host`);
  await until(() => guest && guest.getTitle() === "console", "browser tab");

  // Exactly what the app page sends when the webview attaches.
  const registration = attached.readAttachedBrowserInput({
    browserId: "browser-1",
    serverId: "server-1",
    workspaceId: "workspace-1",
    webContentsId: guest.id,
  });
  assert.ok(registration, "the app page's registration was rejected");
  assert.ok(
    webviews.registerAttachedPaseoBrowser({
      ...registration,
      sender: win.webContents,
      profileSession,
      findWebContents: () => guest,
    }),
  );

  const click = async (id, { button = "left", modifiers = [] } = {}) => {
    const point = await guest.executeJavaScript(
      `(() => { const r = document.getElementById(${jsCodeString(id)}).getBoundingClientRect();
        return { x: Math.round(r.x + 10), y: Math.round(r.y + 10) }; })()`,
    );
    guest.focus();
    for (const type of ["mouseDown", "mouseUp"]) {
      guest.sendInputEvent({
        type,
        ...point,
        button,
        modifiers,
        clickCount: 1,
      });
    }
  };
  const next = async (label, action) => {
    requests.length = 0;
    await action();
    await until(() => requests.length > 0, label);
    await settle();
    assert.equal(requests.length, 1, label);
    assert.equal(requests[0].url, `${origin}${STORE}`, label);
    assert.equal(requests[0].sourceBrowserId, "browser-1", label);
    assert.equal(guest.getURL(), `${origin}/console`, `${label}: the page must stay`);
    assert.equal(BrowserWindow.getAllWindows().length, 1, `${label}: no extra window`);
    console.log(`ok ${label}: ${JSON.stringify({ ...requests[0], url: STORE })}`);
    return requests[0];
  };

  await next("View on Play", () => click("view"));
  await next("window.open", () => click("script"));
  await next("window.open noopener,noreferrer", () => click("noopener"));
  const middle = await next("middle click", () => click("view", { button: "middle" }));
  assert.equal(middle.background, true);
  const modifier = process.platform === "darwin" ? "meta" : "control";
  const ctrl = await next("Ctrl/Cmd click", () => click("view", { modifiers: [modifier] }));
  assert.equal(ctrl.background, true);
  const unprompted = await next("script without a click", () =>
    guest.executeJavaScript(`window.open('${STORE}'); undefined`),
  );
  assert.equal(unprompted.userInitiated, undefined);

  requests.length = 0;
  await click("market");
  await settle();
  assert.equal(requests.length, 0, "market: must not open anything");
  assert.equal(guest.getURL(), `${origin}/console`);
  console.log("ok market: link refused");

  await click("oauth");
  await until(() => guest.getTitle() === "signed-in", "sign-in popup reply through window.opener");
  assert.equal(requests.length, 0);
  console.log("ok sign-in popup kept window.opener");

  // Reported, not asserted: whether input injected by this script counts as a person's click.
  const probe = await next("userInitiated probe", () => click("view"));
  console.log(`injected input marked userInitiated: ${probe.userInitiated === true}`);
  server.close();
}

main().then(
  () => {
    fs.rmSync(userData, { recursive: true, force: true, maxRetries: 3 });
    app.exit(0);
    return null;
  },
  (error) => {
    console.error(error);
    app.exit(1);
  },
);
