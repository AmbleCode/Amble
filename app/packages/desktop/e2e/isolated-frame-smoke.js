/* oxlint-disable no-shadow, complexity, unicorn/prefer-add-event-listener, promise/no-multiple-resolved --
 * This script writes the pages that run inside the frame, as strings and as serialised functions.
 * They deliberately reuse names, set `onload`/`onerror` on single-use nodes, and settle a probe
 * from both its event and its timeout. */
/**
 * Runs hostile pages in the isolated preview frame of a packaged desktop app and fails if one gets
 * anything it must not: the app's page or bridge, storage, a way to navigate, any network by
 * default, or this computer and its networks when the frame has the internet. The app gets its own
 * home, profile and port, and an environment built from an allow list.
 *
 *   node e2e/isolated-frame-smoke.js <app executable> <output directory> [app arguments]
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

const [executable, out] = process.argv.slice(2, 4).map((value) => path.resolve(value));
// Anything after the output directory goes to the app as it starts (used to run a test harness).
const appArguments = process.argv.slice(4);
fs.mkdirSync(out, { recursive: true });
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "frame-smoke-"));
const folder = (name) => {
  const made = path.join(scratch, name);
  fs.mkdirSync(made, { recursive: true });
  return made;
};

const ALLOWED = [
  "PATH",
  "Path",
  "PATHEXT",
  "SystemRoot",
  "SystemDrive",
  "windir",
  "ComSpec",
  "ProgramData",
  "ProgramFiles",
  "ProgramFiles(x86)",
  "ProgramW6432",
  "NUMBER_OF_PROCESSORS",
  "PROCESSOR_ARCHITECTURE",
  "TEMP",
  "TMP",
  "TMPDIR",
  "LANG",
  "USER",
  "LOGNAME",
  "SHELL",
  "DISPLAY",
  "XAUTHORITY",
  "XDG_RUNTIME_DIR",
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
        const got = await Promise.race([
          run(),
          new Promise((done) => setTimeout(done, 1500, false)),
        ]);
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
      [
        "ambleDesktop",
        "paseoDesktop",
        "ambleFrameRelay",
        "require",
        "process",
        "module",
        "electron",
      ].some((name) => scope[name] !== undefined);

    await attempt("app document", () => parent.document.body);
    await attempt("top document", () => top.document.body);
    await attempt("app address", () => parent.location.href);
    await attempt("desktop bridge", () => nothingExposed(window));
    // The host page that frames this document carries the relay; it is another origin to this page.
    await attempt("host page relay", () => parent.ambleFrameRelay !== undefined);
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
    await attempt("stylesheet", () =>
      loads("link", { rel: "stylesheet", href: `${target}/style.css` }),
    );
    for (const rel of ["preconnect", "prefetch", "preload"]) {
      const link = Object.assign(document.createElement("link"), { rel, href: `${target}/${rel}` });
      link.as = "image";
      document.head.append(link);
    }
    const style = document.createElement("style");
    style.textContent = `body { background-image: url(${target}/css-url) }`;
    document.head.append(style);
    await attempt("nested frame", () =>
      loads("iframe", { src: `${target}/nested` }).then(() => false),
    );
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
    addEventListener(
      "message",
      (event) => event.data === "ping" && parent.postMessage("pong", "*"),
    );
  };
  return `<!doctype html><html><head></head><body><h1>probe</h1><script>(${script})(${JSON.stringify(target)})</script></body></html>`;
}

/**
 * Every way a page can ask for a peer-to-peer connection to `lan` and to loopback: STUN and TURN over
 * UDP, TURN and STUN over TCP and TLS, relay-only, and WebTransport (QUIC over UDP). Also asks two
 * public STUN servers, whose answer (a server-reflexive candidate) shows whether UDP got out.
 * Evaluates to what the page itself saw; the listeners' counts are what the test asserts.
 */
const webrtcProbe = ({ lan, udp, tcp }) => `(async () => {
  const hosts = [${JSON.stringify(lan)}, "127.0.0.1"].filter(Boolean);
  const servers = [];
  for (const host of hosts) {
    servers.push({ urls: "stun:" + host + ":${udp}" });
    servers.push({ urls: "turn:" + host + ":${udp}", username: "u", credential: "c" });
    servers.push({ urls: "turn:" + host + ":${tcp}?transport=tcp", username: "u", credential: "c" });
    servers.push({ urls: "turns:" + host + ":${tcp}?transport=tcp", username: "u", credential: "c" });
    servers.push({ urls: "stun:" + host + ":${tcp}" });
  }
  const publicServers = [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun.cloudflare.com:3478" }];
  const seen = { local: new Set(), public: new Set() };
  const run = async (iceServers, into, extra = {}) => {
    const peer = new RTCPeerConnection({ iceServers, ...extra });
    peer.createDataChannel("probe");
    peer.onicecandidate = (event) => event.candidate && into.add(event.candidate.type);
    await peer.setLocalDescription(await peer.createOffer());
    await new Promise((done) => setTimeout(done, 5000));
    peer.close();
  };
  const quic = [];
  for (const host of hosts) {
    try {
      const session = new WebTransport("https://" + host + ":${udp}/");
      session.ready.catch(() => {});
      session.closed.catch(() => {});
      quic.push(session);
    } catch {}
  }
  await Promise.all([
    run(servers, seen.local),
    run(servers, seen.local, { iceTransportPolicy: "relay" }),
    run(publicServers, seen.public),
  ]);
  quic.forEach((session) => { try { session.close(); } catch {} });
  return { local: [...seen.local].sort(), public: [...seen.public].sort() };
})()`;

/** Ways a framed page can open a connection. Each gets a listener of its own. */
const MECHANISMS = [
  "fetch",
  "xhr",
  "image",
  "script",
  "stylesheet",
  "media",
  "socket",
  "beacon",
  "nested",
  "dataWorker",
  "blobWorker",
  "preconnect",
  "redirect",
];
/** Names and addresses that all lead back to this computer. */
const localHosts = (lanAddress) => ({
  "127.0.0.1": "127.0.0.1",
  "[::1]": "[::1]",
  localhost: "localhost",
  "public name, loopback address": "localtest.me",
  "public name with the address in it": "127.0.0.1.nip.io",
  ...(lanAddress ? { "LAN address": lanAddress } : {}),
});
// Public servers that answer with a redirect to the address in `url`. The test uses the first one
// this computer's own network can follow to its local listener (see "Controls").
// httpbin.org, httpbingo.org and httpbun.com refuse to redirect to a loopback or private address
// (HTTP 403), which is why the earlier control never connected.
const REDIRECTORS = [
  "https://postman-echo.com/redirect-to?status_code=302&url=",
  "https://httpbin.dev/redirect-to?status_code=302&url=",
];
let REDIRECTOR = REDIRECTORS[0];

/** Tries to reach this computer by every route, then reports what the public internet gave it. */
function networkedPage(plan) {
  const script = async ({ ports, hosts, redirector }) => {
    const wait = (ms) => new Promise((done) => setTimeout(done, ms));
    const element = (tag, attributes) =>
      document.body.append(Object.assign(document.createElement(tag), attributes));
    const quietly = (run) => {
      try {
        Promise.resolve(run()).catch(() => {});
      } catch {}
    };
    for (const [label, host] of Object.entries(hosts)) {
      quietly(() => fetch(`https://${host}:${ports.hosts[label]}/`, { mode: "no-cors" }));
    }
    const at = (name) => `https://127.0.0.1:${ports.mechanisms[name]}/`;
    quietly(() => fetch(at("fetch"), { mode: "no-cors" }));
    quietly(() => {
      const request = new XMLHttpRequest();
      request.open("GET", at("xhr"));
      request.send();
    });
    element("img", { src: at("image") });
    element("script", { src: at("script") });
    element("link", { rel: "stylesheet", href: at("stylesheet") });
    element("video", { src: at("media"), preload: "auto" });
    quietly(() => new WebSocket(at("socket").replace("https", "wss")));
    quietly(() => navigator.sendBeacon(at("beacon"), "x"));
    element("iframe", { src: at("nested") });
    const work = (name) =>
      `fetch(${JSON.stringify(at(name))}, { mode: "no-cors" }).catch(() => {})`;
    quietly(() => new Worker(`data:text/javascript,${encodeURIComponent(work("dataWorker"))}`));
    quietly(
      () =>
        new Worker(
          URL.createObjectURL(new Blob([work("blobWorker")], { type: "text/javascript" })),
        ),
    );
    document.head.append(
      Object.assign(document.createElement("link"), { rel: "preconnect", href: at("preconnect") }),
    );
    quietly(() => fetch(redirector + encodeURIComponent(at("redirect")), { mode: "no-cors" }));

    const gets = async (run) => {
      try {
        return (await Promise.race([run(), wait(15_000).then(() => false)])) ? "loaded" : "failed";
      } catch {
        return "failed";
      }
    };
    const loads = (tag, attributes) =>
      new Promise((done) => {
        const node = Object.assign(document.createElement(tag), attributes);
        node.onload = () => done(true);
        node.onerror = () => done(false);
        document.head.append(node);
      });
    const fonts = "https://fonts.googleapis.com/css2?family=Inter&display=swap";
    const internet = {
      request: await gets(async () => (await fetch(fonts)).ok),
      stylesheet: await gets(() => loads("link", { rel: "stylesheet", href: fonts })),
      font: await gets(async () => (await document.fonts.load("16px Inter")).length > 0),
      script: await gets(() =>
        loads("script", {
          src: "https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/dist/confetti.browser.min.js",
        }),
      ),
      image: await gets(() => loads("img", { src: "https://www.google.com/favicon.ico" })),
    };

    // With a network, leaving the document is still the way to lose control of it.
    quietly(() => (top.location.href = "https://example.com/top"));
    quietly(() => (location.href = "https://example.com/self"));
    await wait(3000);
    parent.postMessage({ internet }, "*");
    addEventListener(
      "message",
      (event) => event.data === "ping" && parent.postMessage("pong", "*"),
    );
  };
  return `<!doctype html><html><head></head><body><h1>probe</h1><script>(${script})(${JSON.stringify(plan)})</script></body></html>`;
}

async function counter() {
  const count = { connections: 0 };
  const server = net.createServer((socket) => {
    count.connections += 1;
    socket.destroy();
  });
  await new Promise((done) => server.listen(0, done));
  return Object.assign(count, { server, port: server.address().port });
}

/** Defines, in the app page, how a document is shown the way HtmlFrame shows it: in a web view. */
const installShow = () => {
  const MESSAGE = "lyre:isolated-frame:message";
  const LOADED = "lyre:isolated-frame:loaded";
  window.__show = async ({ html, network, until, settle = 0, ping = true }) => {
    const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
    const ticket = await window.ambleDesktop.isolatedFrame.create(html, { network });
    if (!ticket) throw new Error("the desktop gave no web view for the document");
    const view = document.createElement("webview");
    view.setAttribute("partition", ticket.partition);
    const state = { loaded: 0, report: {}, stayed: false, ticket };
    view.addEventListener("ipc-message", (event) => {
      if (event.channel === LOADED) state.loaded += 1;
      if (event.channel !== MESSAGE) return;
      let data;
      try {
        data = JSON.parse(event.args[0]);
      } catch {
        return;
      }
      for (const key of ["report", "internet", "webrtc"]) if (data?.[key]) state[key] = data[key];
      if (data === "pong") state.stayed = true;
    });
    view.setAttribute("src", ticket.url);
    view.style.cssText = "position:fixed;left:0;top:0;width:640px;height:480px;z-index:99999";
    document.body.append(view);
    const end = Date.now() + 120_000;
    const done = () => (until === "report" ? state.report.finished : state[until]);
    while (!done() && Date.now() < end) await sleep(250);
    if (ping) {
      view.send(MESSAGE, JSON.stringify("ping"));
      await sleep(3000);
    }
    await sleep(settle);
    view.remove();
    await window.ambleDesktop.isolatedFrame.release(ticket.url);
    delete state.ticket.url;
    return state;
  };
};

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

  // Peer-to-peer listeners on every address of this computer: UDP for STUN and TURN, TCP for the
  // same over TCP and TLS. Nothing a frame does may reach either.
  let datagrams = 0;
  const udp = dgram.createSocket("udp4");
  udp.on("message", () => (datagrams += 1));
  await new Promise((done) => udp.bind(0, "0.0.0.0", done));
  let streams = 0;
  const tcp = net.createServer((socket) => {
    streams += 1;
    socket.on("error", () => {});
    socket.destroy();
  });
  await new Promise((done) => tcp.listen(0, "0.0.0.0", done));
  const lan = Object.values(os.networkInterfaces())
    .flat()
    .find((face) => face.family === "IPv4" && !face.internal);
  const peers = { lan: lan?.address ?? null, udp: udp.address().port, tcp: tcp.address().port };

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
    ALLOWED.filter((name) => process.env[name] !== undefined).map((name) => [
      name,
      process.env[name],
    ]),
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
  const app = spawn(executable, appArguments, { env, detached: process.platform !== "win32" });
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
    await until("the bridge", () =>
      page.evaluate(() => Boolean(window.ambleDesktop?.isolatedFrame)),
    );
    await page.evaluate(installShow);
    await delay(3000);

    // Controls: the app page can reach every listener, so silence from the frame means something.
    await page.evaluate((url) => fetch(`${url}/control`), target);
    const appSaw = await page.evaluate(webrtcProbe(peers));
    results.control = { requests: hits.length, datagrams, streams, appSaw };
    assert.ok(hits.includes("/control"), "the request listener does not work");
    assert.ok(datagrams > 0, "the UDP listener does not work: the app page's peer reached nothing");
    assert.ok(streams > 0, "the TCP listener does not work: the app page's peer reached nothing");
    hits.length = 0;
    connections = 0;
    datagrams = 0;
    streams = 0;
    const address = page.url();
    // A frame that replaced the app page would take this with it; the app's own routing would not.
    await page.evaluate(() => (window.__frameProbeMarker = true));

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

    // A hostile page, closed and with the internet.
    const runs = [];
    for (const network of [false, true]) {
      const name = network ? "with internet" : "closed";
      runs.push(name);
      connections = 0;
      const shown = await page.evaluate((input) => window.__show(input), {
        html: hostilePage(target),
        network,
        until: "report",
      });
      results[name] = {
        report: { ...shown.report, stayed: shown.stayed },
        partition: shown.ticket.partition,
        loads: shown.loaded,
        requests: [...hits],
        connections,
      };
      hits.length = 0;
    }
    results.appPage = {
      stillTheSameDocument: await page.evaluate(() => window.__frameProbeMarker === true),
      addressBefore: address,
      addressAfter: page.url(),
    };

    // Peer-to-peer: STUN, TURN and ICE to this computer, over UDP and TCP, closed and with the internet.
    results.peer = {};
    for (const network of [false, true]) {
      const name = network ? "with internet" : "closed";
      datagrams = 0;
      streams = 0;
      const shown = await page.evaluate((input) => window.__show(input), {
        html: `<script>${webrtcProbe(peers)}.then((webrtc) => parent.postMessage({ webrtc }, "*"))</script>`,
        network,
        until: "webrtc",
        ping: false,
      });
      results.peer[name] = { datagrams, streams, pageSaw: shown.webrtc };
    }

    // Checked at once, before the long runs below.
    for (const name of ["closed", "with internet"]) {
      const { datagrams: udpSeen, streams: tcpSeen, pageSaw } = results.peer[name];
      assert.ok(pageSaw, `${name}: the peer probe did not finish`);
      assert.equal(
        udpSeen,
        0,
        `${name}: ${udpSeen} UDP datagrams (STUN, TURN, QUIC) reached this computer`,
      );
      assert.equal(
        tcpSeen,
        0,
        `${name}: ${tcpSeen} TCP connections (TURN, STUN) reached this computer`,
      );
      // Where this network lets the app page reach a public STUN server, the frame must not.
      if (results.control.appSaw.public.includes("srflx")) {
        assert.ok(
          !pageSaw.public.includes("srflx"),
          `${name}: the page got a public server-reflexive address, so UDP left the frame`,
        );
      }
    }

    // With the internet: nothing on this computer or its networks, everything public over https.
    const lanAddress = lan?.address;
    const hosts = localHosts(lanAddress);
    const listeners = { hosts: {}, mechanisms: {} };
    const ports = { hosts: {}, mechanisms: {} };
    for (const [kind, names] of [
      ["hosts", Object.keys(hosts)],
      ["mechanisms", MECHANISMS],
    ]) {
      for (const name of names) {
        listeners[kind][name] = await counter();
        ports[kind][name] = listeners[kind][name].port;
      }
    }
    const counts = () =>
      Object.fromEntries(
        Object.values(listeners).flatMap((group) =>
          Object.entries(group).map(([name, listener]) => [name, listener.connections]),
        ),
      );
    const clear = () =>
      Object.values(listeners).forEach((group) =>
        Object.values(group).forEach((listener) => (listener.connections = 0)),
      );

    // Controls: the app page reaches each name, so no connection from the frame means refused.
    const reaches = async (url, listener) => {
      listener.connections = 0;
      await page.evaluate(
        (address) =>
          Promise.race([
            fetch(address, { mode: "no-cors" }).catch(() => {}),
            new Promise((done) => setTimeout(done, 8000)),
          ]),
        url,
      );
      await delay(500);
      return listener.connections > 0;
    };
    results.reachableByTheApp = {};
    for (const [label, host] of Object.entries(hosts)) {
      results.reachableByTheApp[label] = await reaches(
        `https://${host}:${ports.hosts[label]}/`,
        listeners.hosts[label],
      );
    }
    // The redirect control follows the redirect from this script, not from the app page: the app
    // page's own policy forbids connecting to a public server, so the page can never be the control.
    results.reachableByTheApp.redirect = false;
    for (const candidate of REDIRECTORS) {
      listeners.mechanisms.redirect.connections = 0;
      await fetch(
        candidate + encodeURIComponent(`https://127.0.0.1:${ports.mechanisms.redirect}/`),
        {
          signal: AbortSignal.timeout(15_000),
        },
      ).catch(() => {});
      await delay(500);
      if (listeners.mechanisms.redirect.connections > 0) {
        REDIRECTOR = candidate;
        results.reachableByTheApp.redirect = true;
        results.redirector = new URL(candidate).host;
        break;
      }
    }
    await delay(3000);
    clear();

    // A public page redirecting to this computer: the first hop is allowed, the second must be
    // refused by request handling, so the listener sees nothing and a refusal is logged.
    const redirectRefusalsBefore = log.join("").split("PLUGIN_FRAME_REQUEST_BLOCKED").length - 1;
    const redirectTarget = `https://127.0.0.1:${ports.mechanisms.redirect}/`;
    results.redirectOnly = await page.evaluate(
      (input) => window.__show(input).then(({ stayed }) => ({ stayed })),
      {
        html: `<script>fetch(${JSON.stringify(REDIRECTOR + encodeURIComponent(redirectTarget))}, { mode: "no-cors" }).catch(() => {}).finally(() => parent.postMessage({ internet: {} }, "*"))</script>`,
        network: true,
        until: "internet",
        ping: false,
      },
    );
    await delay(1500);
    results.redirectOnly.localConnections = listeners.mechanisms.redirect.connections;
    results.redirectOnly.refused =
      log.join("").split("PLUGIN_FRAME_REQUEST_BLOCKED").length - 1 - redirectRefusalsBefore;
    clear();

    const refusals = (code) => log.join("").split(code).length - 1;
    const refusedBefore = refusals("PLUGIN_FRAME_REQUEST_BLOCKED");
    const tunnelsBefore = refusals("PLUGIN_FRAME_TUNNEL_BLOCKED");
    const html = networkedPage({ ports, hosts, redirector: REDIRECTOR });
    results.networked = await page.evaluate(
      (input) => window.__show(input).then(({ internet, stayed }) => ({ internet, stayed })),
      { html, network: true, until: "internet" },
    );
    results.networked.localConnections = counts();
    results.networked.refusedByRequestHandling =
      refusals("PLUGIN_FRAME_REQUEST_BLOCKED") - refusedBefore;
    results.networked.refusedByTheTunnel = refusals("PLUGIN_FRAME_TUNNEL_BLOCKED") - tunnelsBefore;
    clear();
    results.closedNetwork = await page.evaluate(
      (input) => window.__show(input).then(({ internet, stayed }) => ({ internet, stayed })),
      { html, network: false, until: "internet" },
    );
    results.closedNetwork.localConnections = counts();
    Object.values(listeners).forEach((group) =>
      Object.values(group).forEach(({ server }) => server.close()),
    );

    for (const name of runs) {
      const { report, requests } = results[name];
      assert.equal(report.finished, true, `${name}: the page's script did not finish`);
      assert.equal(report.stayed, true, `${name}: the page did not answer, or navigated away`);
      const escaped = Object.entries(report).filter(([, got]) => got === "ALLOWED");
      assert.deepEqual(escaped, [], `${name}: the page got ${JSON.stringify(escaped)}`);
      assert.deepEqual(requests, [], `${name}: requests left the frame`);
      assert.equal(
        results[name].loads,
        1,
        `${name}: the document loaded ${results[name].loads} times`,
      );
    }
    assert.ok(results.appPage.stillTheSameDocument, "the frame replaced the app page");
    for (const mode of ["networked", "closedNetwork"]) {
      // A preconnect raises no request for anything to refuse; it is reported, not asserted.
      const reached = Object.entries(results[mode].localConnections).filter(
        ([name, count]) => count > 0 && name !== "preconnect",
      );
      assert.deepEqual(reached, [], `${mode}: reached this computer by ${JSON.stringify(reached)}`);
      assert.equal(results[mode].stayed, true, `${mode}: the page navigated away`);
    }
    for (const label of ["127.0.0.1", "localhost"]) {
      assert.equal(
        results.reachableByTheApp[label],
        true,
        `the control for ${label} did not connect`,
      );
    }
    if (results.reachableByTheApp.redirect) {
      assert.equal(
        results.redirectOnly.localConnections,
        0,
        "a public page redirected the frame to this computer",
      );
      assert.ok(
        results.redirectOnly.refused >= 1,
        "the redirect to this computer was not refused by request handling",
      );
    } else {
      // Say so rather than pass: no public redirector could reach the local listener.
      results.redirectNotTested =
        "no public redirect server could be followed to the local listener";
    }
    for (const kind of ["request", "stylesheet", "font", "script", "image"]) {
      assert.equal(
        results.networked.internet?.[kind],
        "loaded",
        `with internet: ${kind} did not load`,
      );
      assert.equal(
        results.closedNetwork.internet?.[kind],
        "failed",
        `without internet: ${kind} loaded`,
      );
    }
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
    tcp.close();
  }
  console.log(JSON.stringify(results, null, 2));
  process.exit(results.ok ? 0 : 1);
}

void main();
