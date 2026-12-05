// Amble bot desktop agent. Runs inside the bot-desktop container image, never in the Amble app.
// Node built-ins only (no dependencies). Original Amble code, no third-party source copied.
//
// Endpoints (all HTTPS is terminated by the Fly proxy; this listens on plain HTTP inside the VM):
//   GET  /healthz         unauthenticated; 200 only when the X display answers
//   GET  /v1/screenshot   Bearer <LYRE_DESKTOP_TOKEN> or takeover token; PNG of the display
//   POST /v1/input        takeover token only; mouse/key/text/wheel via xdotool (no shell)
//   POST /v1/launch       Bearer or takeover token; starts Chromium (optionally at a URL)
//   GET  /                takeover page; requires a valid ?t= takeover token
//
// The takeover token is `<expiresAtMs>.<hmac>` minted by the host from the same derived token
// (see song-bot-isolation-fly/desktop-token.ts). It is bot-scoped and short-lived.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

export function verifyTakeoverToken(desktopToken, botId, token, nowMs) {
  if (typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [exp, signature] = parts;
  if (!/^\d{1,16}$/u.test(exp) || !signature) return false;
  const expiresAtMs = Number(exp);
  if (expiresAtMs <= nowMs) return false;
  const expected = Buffer.from(
    createHmac("sha256", desktopToken)
      .update(`takeover\u0000${botId}\u0000${expiresAtMs}`)
      .digest("base64url"),
  );
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function safeEqual(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const KEY = /^[A-Za-z0-9_+]{1,32}$/u;
const BUTTONS = { left: "1", middle: "2", right: "3" };

const inside = (v, max) => Number.isFinite(v) && v >= 0 && v < max;
const pointOf = (event, bounds) =>
  inside(event.x, bounds.width) && inside(event.y, bounds.height)
    ? ["mousemove", String(Math.round(event.x)), String(Math.round(event.y))]
    : null;

function mouseCommands(event, bounds) {
  const move = pointOf(event, bounds);
  if (!move) return null;
  if (event.action === "move") return [move];
  const button = BUTTONS[event.button ?? "left"];
  if (!button) return null;
  if (event.action === "down") return [move, ["mousedown", button]];
  if (event.action === "up") return [move, ["mouseup", button]];
  return null;
}

function wheelCommands(event, bounds) {
  const move = pointOf(event, bounds);
  if (!move || !Number.isFinite(event.deltaY)) return null;
  const clicks = Math.min(10, Math.max(1, Math.round(Math.abs(event.deltaY) / 100)));
  return [move, ["click", "--repeat", String(clicks), event.deltaY < 0 ? "4" : "5"]];
}

function textCommands(event) {
  if (typeof event.text !== "string" || event.text.length < 1 || event.text.length > 512) {
    return null;
  }
  return [["type", "--delay", "40", "--", event.text]];
}

/** Validates an input event and returns xdotool argument vectors, or null. Exported for tests. */
export function inputCommands(event, bounds) {
  if (!event || typeof event !== "object") return null;
  if (event.type === "mouse") return mouseCommands(event, bounds);
  if (event.type === "wheel") return wheelCommands(event, bounds);
  if (event.type === "key") {
    if (typeof event.key !== "string" || !KEY.test(event.key)) return null;
    return [["key", "--", event.key]];
  }
  if (event.type === "text") return textCommands(event);
  return null;
}

/** Reads a small JSON body. Returns {status} on failure or {value}. Empty body gives {}. */
async function readJson(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 4096) return { status: 413 };
    chunks.push(chunk);
  }
  if (size === 0) return { value: {} };
  try {
    return { value: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
  } catch {
    return { status: 400 };
  }
}

/** Only http(s) and short data: URLs may be opened; returns the URL or null. Exported for tests. */
export function launchUrl(value) {
  if (value === undefined) return "about:blank";
  if (typeof value !== "string" || value.length > 2048) return null;
  if (value.startsWith("data:text/html")) return value;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}

const PAGE = (nonce) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Bot desktop</title>
<style>html,body{margin:0;background:#111;color:#ddd;font:14px system-ui}
#bar{padding:6px 10px;display:flex;gap:10px;align-items:center}
#screen{display:block;max-width:100%;cursor:crosshair;outline:none}</style></head>
<body><div id="bar"><span id="state">Connecting…</span></div>
<img id="screen" tabindex="0" alt="Bot desktop" draggable="false">
<textarea id="ime" aria-label="Keyboard input" autocomplete="off" autocapitalize="off" spellcheck="false" style="position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;border:0;padding:0;resize:none"></textarea>
<script nonce="${nonce}">
const params = new URLSearchParams(location.search);
const token = params.get("t");
history.replaceState(null, "", location.pathname);
const img = document.getElementById("screen");
const state = document.getElementById("state");
let dead = false;
const headers = { "x-takeover": token };
async function frame() {
  if (dead) return;
  try {
    const r = await fetch("/v1/screenshot", { headers });
    if (r.status === 401) { dead = true; state.textContent = "Session expired. Open the desktop again from Amble."; return; }
    if (r.ok) { const u = URL.createObjectURL(await r.blob()); const old = img.src; img.src = u; if (old.startsWith("blob:")) URL.revokeObjectURL(old); state.textContent = "Live"; }
  } catch { state.textContent = "Reconnecting…"; }
  setTimeout(frame, 400);
}
function point(e) {
  const b = img.getBoundingClientRect();
  return { x: (e.clientX - b.left) * (img.naturalWidth / b.width), y: (e.clientY - b.top) * (img.naturalHeight / b.height) };
}
// Input is sent one request at a time, in order: concurrent requests race in xdotool and drop or
// reorder keystrokes. Mouse moves are skipped while others are queued so a slow link stays current.
let chain = Promise.resolve();
let queued = 0;
function send(event) {
  if (dead) return;
  if (event.type === "mouse" && event.action === "move" && queued > 2) return;
  queued++;
  chain = chain
    .then(() => fetch("/v1/input", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(event) }))
    .catch(() => {})
    .finally(() => { queued--; });
}
const names = { 0: "left", 1: "middle", 2: "right" };
img.addEventListener("mousemove", (e) => send({ type: "mouse", action: "move", ...point(e) }));
img.addEventListener("mousedown", (e) => { img.focus(); send({ type: "mouse", action: "down", button: names[e.button] ?? "left", ...point(e) }); });
img.addEventListener("mouseup", (e) => send({ type: "mouse", action: "up", button: names[e.button] ?? "left", ...point(e) }));
img.addEventListener("contextmenu", (e) => e.preventDefault());
img.addEventListener("wheel", (e) => { e.preventDefault(); send({ type: "wheel", deltaY: e.deltaY, ...point(e) }); }, { passive: false });
const special = { Enter: "Return", Backspace: "BackSpace", Tab: "Tab", Escape: "Escape", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Delete: "Delete", Home: "Home", End: "End", PageUp: "Prior", PageDown: "Next" };
// Keys go through a hidden textarea so dead keys, IME composition and emoji pickers work: those
// produce composition or input events, not one keydown per character.
const ime = document.getElementById("ime");
img.addEventListener("focus", () => ime.focus());
const chars = (text) => Array.from(text).length;
ime.addEventListener("compositionend", (e) => { if (e.data) send({ type: "text", text: e.data }); ime.value = ""; });
ime.addEventListener("input", (e) => {
  if (e.isComposing) return;
  if (ime.value) send({ type: "text", text: ime.value });
  ime.value = "";
});
ime.addEventListener("keydown", (e) => {
  if (e.isComposing || e.key === "Process" || e.key === "Dead") return;
  // The viewer's Cmd (Mac) acts as the desktop's Ctrl, so Cmd+A selects all in the bot desktop.
  if (e.metaKey || e.ctrlKey || e.altKey) {
    const base = special[e.key] ?? (e.key.length === 1 ? e.key.toLowerCase() : null);
    if (!base || !/^[A-Za-z0-9_]+$/.test(base)) return;
    e.preventDefault();
    const mods = [e.ctrlKey || e.metaKey ? "ctrl" : "", e.altKey ? "alt" : "", e.shiftKey ? "shift" : ""].filter(Boolean);
    send({ type: "key", key: [...mods, base].join("+") });
    return;
  }
  e.preventDefault();
  if (special[e.key]) send({ type: "key", key: special[e.key] });
  else if (chars(e.key) === 1) send({ type: "text", text: e.key });
});
frame();
</script></body></html>`;

export function startAgent(env = process.env, deps = {}) {
  const token = env.LYRE_DESKTOP_TOKEN;
  const botId = env.LYRE_DESKTOP_BOT_ID;
  const port = Number(env.LYRE_DESKTOP_PORT ?? 8080);
  if (!token || !botId) throw new Error("LYRE_DESKTOP_TOKEN and LYRE_DESKTOP_BOT_ID are required");
  const display = env.DISPLAY ?? ":99";
  const now = deps.now ?? Date.now;
  const run =
    deps.run ??
    (async (file, args, options = {}) => {
      const { stdout } = await promisify(execFile)(file, args, {
        env: { ...process.env, DISPLAY: display, LANG: "C.UTF-8", LC_ALL: "C.UTF-8" },
        timeout: 5000,
        encoding: "buffer",
        maxBuffer: 8 * 1024 * 1024,
        ...options,
      });
      return stdout;
    });

  let bounds = null;
  async function readBounds() {
    const out = (await run("xdotool", ["getdisplaygeometry"])).toString().trim().split(/\s+/u);
    const [width, height] = out.map(Number);
    if (!(width > 0 && height > 0)) throw new Error("display unavailable");
    bounds = { width, height };
    return bounds;
  }

  function authorized(request, url, allowBearer) {
    const takeover = request.headers["x-takeover"] ?? url.searchParams.get("t");
    if (typeof takeover === "string" && verifyTakeoverToken(token, botId, takeover, now()))
      return "takeover";
    const header = request.headers.authorization;
    if (
      allowBearer &&
      typeof header === "string" &&
      header.startsWith("Bearer ") &&
      safeEqual(header.slice(7), token)
    )
      return "bearer";
    return null;
  }

  // Chromium runs as the same unprivileged user. --no-sandbox is required: the container has no
  // user namespaces for the sandbox, and the egress policy plus the unprivileged user are the
  // boundary. A second launch reuses the profile, so Chromium opens a tab in the running window.
  const launch =
    deps.launch ??
    ((url) => {
      const child = spawn(
        "chromium",
        [
          "--no-sandbox",
          "--disable-gpu",
          "--disable-dev-shm-usage",
          "--no-first-run",
          "--test-type",
          "--no-default-browser-check",
          "--user-data-dir=/tmp/amble-chromium",
          "--window-position=0,0",
          "--window-size=1280,800",
          url,
        ],
        { env: { ...process.env, DISPLAY: display }, stdio: "ignore", detached: true },
      );
      child.on("error", () => {});
      child.unref();
    });

  // Input commands from all requests run strictly one after another.
  let inputChain = Promise.resolve();
  function runInput(commands) {
    const job = (async () => {
      await inputChain;
      for (const args of commands) await run("xdotool", args);
    })();
    inputChain = job.catch(() => undefined);
    return job;
  }

  let shotInFlight = null;
  function screenshot() {
    // Single-flight: concurrent viewers share one capture.
    shotInFlight ??= run("import", ["-window", "root", "png:-"]).finally(() => {
      shotInFlight = null;
    });
    return shotInFlight;
  }

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const send = (status, body, type = "text/plain; charset=utf-8", extra = {}) => {
      response.writeHead(status, {
        "content-type": type,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
        ...extra,
      });
      response.end(body);
    };
    const routes = {
      "GET /healthz": async () => {
        await readBounds();
        return send(200, "ok");
      },
      "GET /": async () => {
        if (authorized(request, url, false) !== "takeover") return send(401, "unauthorized");
        const nonce = randomBytes(16).toString("base64");
        return send(200, PAGE(nonce), "text/html; charset=utf-8", {
          "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'`,
        });
      },
      "GET /v1/screenshot": async () => {
        if (!authorized(request, url, true)) return send(401, "unauthorized");
        return send(200, await screenshot(), "image/png");
      },
      "POST /v1/input": async () => {
        if (authorized(request, url, false) !== "takeover") return send(401, "unauthorized");
        const parsed = await readJson(request);
        if (parsed.status)
          return send(parsed.status, parsed.status === 413 ? "too large" : "invalid");
        const commands = inputCommands(parsed.value, bounds ?? (await readBounds()));
        if (!commands) return send(400, "invalid");
        await runInput(commands);
        return send(204, "");
      },
      "POST /v1/launch": async () => {
        if (!authorized(request, url, true)) return send(401, "unauthorized");
        const parsed = await readJson(request);
        if (parsed.status)
          return send(parsed.status, parsed.status === 413 ? "too large" : "invalid");
        const body = parsed.value;
        const target = launchUrl(body && typeof body === "object" ? body.url : undefined);
        if (!target) return send(400, "invalid");
        launch(target);
        return send(202, "");
      },
    };
    try {
      const route = Object.hasOwn(routes, `${request.method} ${url.pathname}`)
        ? routes[`${request.method} ${url.pathname}`]
        : null;
      return route ? await route() : send(404, "not found");
    } catch {
      return send(503, "unavailable");
    }
  });
  server.listen(port, "0.0.0.0");
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startAgent();
}
