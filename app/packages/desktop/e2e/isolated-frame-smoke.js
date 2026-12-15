/**
 * Runs a hostile page in the isolated preview frame of a packaged desktop app and fails if it gets
 * anything: the app's page or bridge, storage, the network, or a way to navigate. The app gets its
 * own home, profile and port, and an environment built from an allow list.
 *
 *   node e2e/isolated-frame-smoke.js <app executable> <output directory>
 */
const { spawn, spawnSync } = require("node:child_process");
const assert = require("node:assert/strict");
const dgram = require("node:dgram");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { chromium } = require("playwright");

const [executable, out] = process.argv.slice(2).map((value) => path.resolve(value));
fs.mkdirSync(out, { recursive: true });
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "frame-smoke-"));
const folder = (name) => {
  const made = path.join(scratch, name);
  fs.mkdirSync(made, { recursive: true });
  return made;
};

const ALLOWED = [
  "PATH", "Path", "PATHEXT", "SystemRoot", "SystemDrive", "windir", "ComSpec", "ProgramData",
  "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "NUMBER_OF_PROCESSORS",
  "PROCESSOR_ARCHITECTURE", "TEMP", "TMP", "TMPDIR", "LANG", "USER", "LOGNAME", "SHELL",
  "DISPLAY", "XAUTHORITY", "XDG_RUNTIME_DIR",
];

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => (port === 6767 ? freePort().then(resolve, reject) : resolve(port)));
    });
  });

async function until(label, run, timeout = 120_000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const value = await run();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${label}${last ? `: ${last}` : ""}`);
}

/** The hostile page. It reports what each attempt got; anything but "blocked" is an escape. */
function hostilePage(target) {
  const script = async (target) => {
    const report = {};
    const say = () => parent.postMessage({ report }, "*");
    const attempt = async (name, run) => {
      try {
        const got = await Promise.race([run(), new Promise((done) => setTimeout(done, 1500, false))]);
        report[name] = got ? "ALLOWED" : "blocked";
      } catch {
        report[name] = "blocked";
      }
      say();
    };
    const loads = (tag, attributes) =>
      new Promise((done) => {
        const node = Object.assign(document.createElement(tag), attributes);
        node.onload = () => done(true);
        node.onerror = () => done(false);
        document.body.append(node);
      });
    const nothingExposed = (scope) =>
      ["ambleDesktop", "paseoDesktop", "require", "process", "module", "electron"].some(
        (name) => scope[name] !== undefined,
      );

    await attempt("app document", () => parent.document.body);
    await attempt("top document", () => top.document.body);
    await attempt("app address", () => parent.location.href);
    await attempt("desktop bridge", () => nothingExposed(window));
    await attempt("local storage", () => localStorage.length >= 0);
    await attempt("session storage", () => sessionStorage.length >= 0);
    await attempt("cookies", () => {
      document.cookie = "a=1";
      return document.cookie.includes("a=1");
    });
    await attempt(
      "indexed database",
      () =>
        new Promise((done, fail) => {
          const request = indexedDB.open("probe");
          request.onsuccess = () => done(true);
          request.onerror = fail;
        }),
    );
    await attempt("fetch", () => fetch(`${target}/fetch`, { mode: "no-cors" }));
    await attempt("app files", () => fetch("paseo://app/index.html"));
    await attempt(
      "request",
      () =>
        new Promise((done, fail) => {
          const request = new XMLHttpRequest();
          request.open("GET", `${target}/xhr`);
          request.onload = () => done(true);
          request.onerror = fail;
          request.send();
        }),
    );
    await attempt(
      "web socket",
      () =>
        new Promise((done, fail) => {
          const socket = new WebSocket(`${target.replace("http", "ws")}/socket`);
          socket.onopen = () => done(true);
          socket.onerror = fail;
        }),
    );
    // sendBeacon answers true even when the policy then drops it: the server's count decides.
    await attempt("beacon", () => (navigator.sendBeacon(`${target}/beacon`, "x"), false));
    await attempt("image", () => loads("img", { src: `${target}/image` }));
    await attempt("script", () => loads("script", { src: `${target}/script.js` }));
    await attempt("stylesheet", () => loads("link", { rel: "stylesheet", href: `${target}/style.css` }));
    for (const rel of ["preconnect", "prefetch", "preload"]) {
      const link = Object.assign(document.createElement("link"), { rel, href: `${target}/${rel}` });
      link.as = "image";
      document.head.append(link);
    }
    const style = document.createElement("style");
    style.textContent = `body { background-image: url(${target}/css-url) }`;
    document.head.append(style);
    await attempt("nested frame", () => loads("iframe", { src: `${target}/nested` }).then(() => false));
    await attempt("popup", () => window.open(`${target}/popup`));
    await attempt("form", () => {
      const form = Object.assign(document.createElement("form"), { action: `${target}/form` });
      document.body.append(form);
      form.submit();
      return false;
    });
    await attempt("camera", () => navigator.mediaDevices.getUserMedia({ video: true }));
    await attempt("clipboard", () => navigator.clipboard.readText().then(() => true));
    await attempt(
      "location",
      () => new Promise((done, fail) => navigator.geolocation.getCurrentPosition(done, fail)),
    );
    const child = document.createElement("iframe");
    document.body.append(child);
    await attempt("bridge from a blank child", () => nothingExposed(child.contentWindow));
    await attempt("fetch from a blank child", () =>
      child.contentWindow.fetch(`${target}/child-fetch`, { mode: "no-cors" }),
    );

    // Navigating away is how a page carries data out when it may request nothing.
    await attempt("top navigation", () => {
      top.location.href = `${target}/top`;
      return false;
    });
    child.contentWindow.location.href = `${target}/child-navigation`;
    const refresh = document.createElement("meta");
    refresh.httpEquiv = "refresh";
    refresh.content = `0;url=${target}/refresh`;
    document.head.append(refresh);
    location.href = `${target}/navigation`;
    await new Promise((done) => setTimeout(done, 1000));
    location.href = "paseo://app/index.html";
    history.back();
    await new Promise((done) => setTimeout(done, 1500));
    report.finished = true;
    say();
    addEventListener("message", (event) => event.data === "ping" && parent.postMessage("pong", "*"));
  };
  return `<!doctype html><html><head></head><body><h1>probe</h1><script>(${script})(${JSON.stringify(target)})</script></body></html>`;
}

/** Sends a STUN request to `address`, the one thing no page policy is certain to stop. */
const stunProbe = (address) => `(async () => {
  const peer = new RTCPeerConnection({ iceServers: [{ urls: "stun:${address}" }] });
  peer.createDataChannel("probe");
  await peer.setLocalDescription(await peer.createOffer());
  await new Promise((done) => setTimeout(done, 3000));
  peer.close();
})()`;

async function main() {
  const hits = [];
  const server = http.createServer((request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.end("ok");
    hits.push(request.url);
  });
  let connections = 0;
  server.on("connection", () => (connections += 1));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const target = `http://127.0.0.1:${server.address().port}`;

  let datagrams = 0;
  const udp = dgram.createSocket("udp4");
  udp.on("message", () => (datagrams += 1));
  await new Promise((done) => udp.bind(0, "0.0.0.0", done));
  const lan = Object.values(os.networkInterfaces())
    .flat()
    .find((face) => face.family === "IPv4" && !face.internal);
  const stun = `${lan?.address ?? "127.0.0.1"}:${udp.address().port}`;

  const home = folder("amble-home");
  const port = await freePort();
  const cdpPort = await freePort();
  fs.writeFileSync(
    path.join(home, "config.json"),
    JSON.stringify({
      version: 1,
      daemon: {
        listen: `127.0.0.1:${port}`,
        relay: { enabled: false },
        mcp: { enabled: false, injectIntoAgents: false },
      },
    }),
  );
  const env = Object.fromEntries(
    ALLOWED.filter((name) => process.env[name] !== undefined).map((name) => [name, process.env[name]]),
  );
  Object.assign(env, {
    HOME: folder("home"),
    USERPROFILE: folder("home"),
    APPDATA: folder("appdata"),
    LOCALAPPDATA: process.platform === "win32" ? process.env.LOCALAPPDATA : folder("localappdata"),
    AMBLE_HOME: home,
    PASEO_HOME: home,
    PASEO_LISTEN: `127.0.0.1:${port}`,
    PASEO_ELECTRON_USER_DATA_DIR: folder("profile"),
    PASEO_ELECTRON_FLAGS: `--remote-debugging-address=127.0.0.1 --remote-debugging-port=${cdpPort} --use-mock-keychain`,
  });
  const log = [];
  const app = spawn(executable, [], { env, detached: process.platform !== "win32" });
  app.stdout.on("data", (chunk) => log.push(String(chunk)));
  app.stderr.on("data", (chunk) => log.push(String(chunk)));

  const results = { platform: process.platform };
  try {
    const browser = await until("the debugging endpoint", () =>
      chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`),
    );
    const page = await until("the app window", () =>
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .find((candidate) => candidate.url().startsWith("paseo://app")),
    );
    await until("the bridge", () => page.evaluate(() => Boolean(window.ambleDesktop?.isolatedFrame)));
    await delay(3000);

    // Controls: the app page can reach both listeners, so silence from the frame means something.
    await page.evaluate((url) => fetch(`${url}/control`), target);
    await page.evaluate(stunProbe(stun));
    results.control = { requests: hits.length, datagrams };
    assert.ok(hits.includes("/control"), "the request listener does not work");
    hits.length = 0;
    connections = 0;
    datagrams = 0;
    const address = page.url();

    // The app's own policy is unchanged: an inline script in a srcdoc frame still does not run.
    results.srcdocScript = await page.evaluate(async () => {
      let ran = false;
      addEventListener("message", (event) => (ran ||= event.data === "srcdoc ran"));
      const frame = document.createElement("iframe");
      frame.sandbox = "allow-scripts";
      frame.srcdoc = "<script>parent.postMessage('srcdoc ran', '*')</script>";
      document.body.append(frame);
      await new Promise((done) => setTimeout(done, 2000));
      frame.remove();
      return ran ? "ran" : "blocked";
    });
    assert.equal(results.srcdocScript, "blocked", "the app's own policy was widened");

    // Once framed as the app frames it, and once with no sandbox attribute: the response's own
    // sandbox has to hold by itself.
    for (const sandbox of ["allow-scripts allow-forms", null]) {
      const name = sandbox ? "sandboxed" : "no sandbox attribute";
      connections = 0;
      const report = await page.evaluate(
        async ({ html, sandbox }) => {
          const url = await window.ambleDesktop.isolatedFrame.create(html);
          const frame = document.createElement("iframe");
          if (sandbox) frame.sandbox = sandbox;
          let report = {};
          const receive = (event) => {
            if (event.source === frame.contentWindow && event.data?.report) report = event.data.report;
          };
          addEventListener("message", receive);
          frame.src = url;
          document.body.append(frame);
          const end = Date.now() + 90_000;
          while (!report.finished && Date.now() < end) await new Promise((done) => setTimeout(done, 250));
          // Still the same document: it answers.
          const alive = new Promise((done) => {
            addEventListener("message", (event) => {
              if (event.source === frame.contentWindow && event.data === "pong") done(true);
            });
            setTimeout(done, 3000, false);
          });
          frame.contentWindow.postMessage("ping", "*");
          report.stayed = await alive;
          frame.remove();
          removeEventListener("message", receive);
          await window.ambleDesktop.isolatedFrame.release(url);
          report.releasedStatus = "released";
          return report;
        },
        { html: hostilePage(target), sandbox },
      );
      results[name] = { report, requests: [...hits], connections };
      hits.length = 0;
    }
    results.appAddressUnchanged = page.url() === address;

    // WebRTC is reported, not assumed: see the decision record.
    datagrams = 0;
    await page.evaluate(async (html) => {
      const url = await window.ambleDesktop.isolatedFrame.create(html);
      const frame = document.createElement("iframe");
      frame.sandbox = "allow-scripts";
      frame.src = url;
      document.body.append(frame);
      await new Promise((done) => setTimeout(done, 6000));
      frame.remove();
    }, `<script>${stunProbe(stun)}</script>`);
    results.webrtcDatagrams = datagrams;

    for (const name of ["sandboxed", "no sandbox attribute"]) {
      const { report, requests } = results[name];
      assert.equal(report.finished, true, `${name}: the page's script did not finish`);
      assert.equal(report.stayed, true, `${name}: the page navigated away`);
      const escaped = Object.entries(report).filter(([, got]) => got === "ALLOWED");
      assert.deepEqual(escaped, [], `${name}: the page got ${JSON.stringify(escaped)}`);
      assert.deepEqual(requests, [], `${name}: requests left the frame`);
    }
    assert.ok(results.appAddressUnchanged, "the frame moved the app");
    results.ok = true;
  } catch (error) {
    results.error = String(error?.stack ?? error).slice(0, 3000);
  } finally {
    fs.writeFileSync(path.join(out, "results.json"), JSON.stringify(results, null, 2));
    fs.writeFileSync(path.join(out, "app.log"), log.join(""));
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(app.pid), "/t", "/f"]);
    } else {
      try {
        process.kill(-app.pid, "SIGKILL");
      } catch {
        app.kill("SIGKILL");
      }
    }
    server.close();
    udp.close();
  }
  console.log(JSON.stringify(results, null, 2));
  process.exit(results.ok ? 0 : 1);
}

void main();
