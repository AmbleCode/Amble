const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { WebSocketServer } = require("ws");
const {
  createPreviewTestHttpBridge,
  HTTP_PATH,
  allowsFixtureOrigin,
} = require("./preview-test-http.cjs");

test("fixture HTTP rejects LAN peers and non-loopback origins", () => {
  assert.equal(allowsFixtureOrigin("127.0.0.1", "http://mobile.localhost:6777"), true);
  for (const [peer, origin] of [
    ["10.0.0.3", "http://localhost:8086"],
    ["127.0.0.1", undefined],
    ["127.0.0.1", "https://untrusted.example"],
    ["127.0.0.1", "http://localhost.attacker.example"],
  ])
    assert.equal(allowsFixtureOrigin(peer, origin), false);
});
test("abandoning an open response immediately closes the pending backend socket", async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "amble-http-abort-"));
  const secretFile = path.join(home, "secret");
  await fs.writeFile(secretFile, "s".repeat(43));
  const backend = http.createServer();
  let peer;
  let accept;
  const upgraded = new Promise((resolve) => {
    accept = resolve;
  });
  backend.on("upgrade", (_req, socket) => {
    peer = socket;
    accept();
  });
  await new Promise((resolve) => backend.listen(0, "127.0.0.1", resolve));
  const bridge = createPreviewTestHttpBridge({ secretFile, port: backend.address().port });
  const front = http.createServer((req, res) => bridge.handle(req, res, () => res.end()));
  await new Promise((resolve) => front.listen(0, "127.0.0.1", resolve));
  const request = http.request({
    host: "127.0.0.1",
    port: front.address().port,
    path: HTTP_PATH,
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://127.0.0.1:12345" },
  });
  request.on("error", () => {});
  request.end(JSON.stringify({ op: "open" }));
  try {
    await upgraded;
    const closed = new Promise((resolve) => {
      peer.once("end", resolve);
      peer.once("close", resolve);
    });
    peer.resume();
    request.destroy();
    await Promise.race([
      closed,
      new Promise((_resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Pending backend was not disposed")), 1000);
        timer.unref();
      }),
    ]);
  } finally {
    request.destroy();
    peer?.destroy();
    bridge.close();
    front.closeAllConnections();
    backend.closeAllConnections();
    await Promise.all([
      new Promise((resolve) => front.close(resolve)),
      new Promise((resolve) => backend.close(resolve)),
    ]);
    await fs.rm(home, { recursive: true, force: true });
  }
});
test("HTTP session preserves JSON order, strips browser credentials, bounds polls and closes its backend", async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "amble-http-fixture-"));
  const secretFile = path.join(home, "secret");
  await fs.writeFile(secretFile, "s".repeat(43));
  const backend = http.createServer();
  const wss = new WebSocketServer({ server: backend });
  const headers = [];
  const received = [];
  wss.on("connection", (socket, req) => {
    headers.push(req.headers);
    socket.on("message", (data) => {
      received.push(data.toString());
      socket.send(data.toString());
    });
  });
  await new Promise((resolve) => backend.listen(0, "127.0.0.1", resolve));
  const bridge = createPreviewTestHttpBridge({ secretFile, port: backend.address().port });
  const front = http.createServer((req, res) =>
    bridge.handle(req, res, () => {
      res.writeHead(404);
      res.end();
    }),
  );
  await new Promise((resolve) => front.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${front.address().port}${HTTP_PATH}`;
  const post = (body, origin = "http://127.0.0.1:12345", signal) =>
    fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        Authorization: "DO_NOT_FORWARD",
        Cookie: "DO_NOT_FORWARD",
      },
      body: JSON.stringify(body),
      signal,
    });
  try {
    assert.equal((await post({ op: "open" }, "https://untrusted.example")).status, 403);
    const opened = await post({ op: "open" });
    assert.equal(opened.headers.get("cache-control"), "no-store");
    const { token } = await opened.json();
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(headers[0].authorization, `Bearer ${"s".repeat(43)}`);
    assert.equal(headers[0].cookie, undefined);
    assert.equal(headers[0].origin, undefined);
    const poll = post({ op: "poll", token });
    await new Promise((resolve) => setTimeout(resolve, 15));
    assert.equal((await post({ op: "poll", token })).status, 409);
    for (const frame of ["one", "two"])
      assert.equal((await post({ op: "send", token, frame })).status, 200);
    const frames = (await (await poll).json()).frames;
    if (frames.length < 2)
      frames.push(...(await (await post({ op: "poll", token })).json()).frames);
    assert.deepEqual(frames, ["one", "two"]);
    assert.deepEqual(received, ["one", "two"]);
    assert.equal((await post({ op: "poll", token }, "http://127.0.0.1:54321")).status, 403);
    const pending = post({ op: "poll", token });
    await post({ op: "close", token });
    assert.equal((await (await pending).json()).closed.code, 1000);
    assert.equal((await post({ op: "poll", token })).status, 403);
  } finally {
    bridge.close();
    for (const client of wss.clients) client.terminate();
    wss.close();
    front.closeAllConnections();
    backend.closeAllConnections();
    await Promise.all([
      new Promise((resolve) => front.close(resolve)),
      new Promise((resolve) => backend.close(resolve)),
    ]);
    await fs.rm(home, { recursive: true, force: true });
  }
});
