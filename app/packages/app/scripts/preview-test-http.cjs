const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const { WebSocket } = require("ws");
const HTTP_PATH = "/__amble/test-session";
const MAX_BYTES = 128 * 1024;

function allowsFixtureOrigin(peer, value) {
  let origin;
  try {
    origin = new URL(value);
  } catch {
    return false;
  }
  return (
    ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(peer) &&
    ["http:", "https:"].includes(origin.protocol) &&
    (origin.hostname === "localhost" ||
      origin.hostname === "127.0.0.1" ||
      origin.hostname === "[::1]" ||
      origin.hostname.endsWith(".localhost"))
  );
}

function reply(res, status, body) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}
async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error("PREVIEW_TEST_BODY_LIMIT");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/** HTTP carries the bounded sample socket through older authenticated private viewers. */
function createPreviewTestHttpBridge({ secretFile, port }) {
  if (!/^\d+$/.test(String(port)) || Number(port) < 1 || Number(port) > 65535)
    throw new Error("PREVIEW_TEST_PORT_INVALID");
  const sessions = new Map();
  const finishPoll = (entry) => {
    if (!entry.poll || (!entry.frames.length && !entry.closed)) return;
    clearTimeout(entry.pollTimer);
    const res = entry.poll;
    entry.poll = null;
    const frames = entry.frames.splice(0);
    entry.bytes = 0;
    reply(res, 200, { frames, ...(entry.closed ? { closed: entry.closed } : {}) });
  };
  const stop = (entry, code = 4003, reason = "PREVIEW_TEST_SESSION_EXPIRED") => {
    entry.closed = { code, reason };
    entry.ws.close(code, reason);
    finishPoll(entry);
  };
  const expire = () => {
    for (const [id, entry] of sessions)
      if (Date.now() - entry.seen > 30000) {
        stop(entry);
        sessions.delete(id);
      }
  };
  const timer = setInterval(expire, 2000);
  timer.unref();
  const open = async (origin, response) => {
    expire();
    if (sessions.size >= 32) throw new Error("PREVIEW_TEST_SESSION_LIMIT");
    const info = fs.lstatSync(secretFile);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error("PREVIEW_TEST_SECRET_INVALID");
    const secret = fs.readFileSync(secretFile, "utf8");
    if (!/^[A-Za-z0-9_-]{43}$/.test(secret)) throw new Error("PREVIEW_TEST_SECRET_INVALID");
    const token = randomBytes(32).toString("base64url");
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/preview-test/ws`, {
      headers: { Authorization: `Bearer ${secret}` },
      maxPayload: MAX_BYTES,
    });
    const entry = {
      ws,
      origin,
      seen: Date.now(),
      frames: [],
      bytes: 0,
      closed: null,
      poll: null,
      pollTimer: null,
    };
    sessions.set(token, entry);
    response.once("close", () => {
      if (!response.writableFinished) {
        sessions.delete(token);
        ws.terminate();
      }
    });
    ws.on("message", (data, binary) => {
      const text = data.toString();
      const size = Buffer.byteLength(JSON.stringify(text));
      if (binary || entry.frames.length >= 32 || entry.bytes + size > MAX_BYTES - 1024) {
        stop(entry, 4003, "PREVIEW_TEST_FRAME_LIMIT");
        return;
      }
      entry.bytes += size;
      entry.frames.push(text);
      finishPoll(entry);
    });
    ws.on("close", (code, reason) => {
      entry.closed = { code, reason: reason.toString().slice(0, 120) };
      finishPoll(entry);
    });
    ws.on("error", () => {
      entry.closed = { code: 1006, reason: "PREVIEW_TEST_BACKEND_UNAVAILABLE" };
      finishPoll(entry);
    });
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        ws.terminate();
        reject(new Error("PREVIEW_TEST_BACKEND_TIMEOUT"));
      }, 5000);
      ws.once("open", () => {
        clearTimeout(timeout);
        resolve();
      });
      ws.once("error", () => {
        clearTimeout(timeout);
        reject(new Error("PREVIEW_TEST_BACKEND_UNAVAILABLE"));
      });
      ws.once("close", () => {
        clearTimeout(timeout);
        reject(new Error("PREVIEW_TEST_OPEN_ABORTED"));
      });
    }).catch((error) => {
      sessions.delete(token);
      throw error;
    });
    return token;
  };
  const dispatch = async (req, res) => {
    if (
      req.method !== "POST" ||
      !allowsFixtureOrigin(req.socket.remoteAddress, req.headers.origin) ||
      req.headers["content-type"]?.split(";")[0] !== "application/json"
    ) {
      reply(res, 403, { error: "PREVIEW_TEST_ACCESS_DENIED" });
      return;
    }
    const body = await readBody(req);
    if (body.op === "open") {
      reply(res, 200, { token: await open(req.headers.origin, res) });
      return;
    }
    const entry = typeof body.token === "string" ? sessions.get(body.token) : null;
    if (!entry || entry.origin !== req.headers.origin || Date.now() - entry.seen > 30000) {
      reply(res, 403, { error: "PREVIEW_TEST_SESSION_EXPIRED" });
      return;
    }
    entry.seen = Date.now();
    if (body.op === "close") {
      stop(entry, 1000, "Preview closed");
      sessions.delete(body.token);
      reply(res, 200, { closed: true });
      return;
    }
    if (body.op === "send") {
      if (
        typeof body.frame !== "string" ||
        Buffer.byteLength(body.frame) > MAX_BYTES - 1024 ||
        entry.ws.readyState !== WebSocket.OPEN ||
        entry.ws.bufferedAmount > MAX_BYTES
      )
        throw new Error("PREVIEW_TEST_FRAME_DENIED");
      await new Promise((resolve, reject) => {
        entry.ws.send(body.frame, (error) => {
          if (error) reject(error);
          else resolve();
        });
      });
      reply(res, 200, { accepted: true });
      return;
    }
    if (body.op === "poll") {
      if (entry.poll) {
        reply(res, 409, { error: "PREVIEW_TEST_POLL_PENDING" });
        return;
      }
      entry.poll = res;
      entry.pollTimer = setTimeout(() => {
        if (entry.poll === res) {
          entry.poll = null;
          reply(res, 200, { frames: [] });
        }
      }, 10000);
      res.once("close", () => {
        if (entry.poll === res) {
          entry.poll = null;
          clearTimeout(entry.pollTimer);
        }
      });
      finishPoll(entry);
      return;
    }
    reply(res, 400, { error: "PREVIEW_TEST_OPERATION_DENIED" });
  };
  return {
    handle(req, res, next) {
      if (req.url !== HTTP_PATH) return next();
      void dispatch(req, res).catch(() =>
        reply(res, 400, { error: "PREVIEW_TEST_REQUEST_FAILED" }),
      );
    },
    close() {
      clearInterval(timer);
      for (const entry of sessions.values()) stop(entry);
      sessions.clear();
    },
  };
}
module.exports = { createPreviewTestHttpBridge, HTTP_PATH, allowsFixtureOrigin };
