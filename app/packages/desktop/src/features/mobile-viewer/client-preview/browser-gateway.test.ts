import http from "node:http";
import { connect } from "node:net";
import { Duplex } from "node:stream";
import { expect, test } from "vitest";
import { createBrowserPreviewGateway } from "./browser-gateway.js";

const denied = { type: "amble.preview.denied", code: "PREVIEW_PAID_REQUIRED" };
const input = {
  offer: {
    serverId: "fixture",
    daemonPublicKeyB64: "fixture",
    relayEndpoint: "fixture.invalid:443",
    relayUseTls: true,
  },
  credential: "fixture-credential",
  target: { workspaceId: "fixture", scriptName: "preview" },
};

test("a failed app request preserves the document while failed navigation remains an error", async () => {
  const app = http.createServer((req, res) => {
    if (req.url === "/broken") req.socket.destroy();
    else res.end("App remains interactive");
  });
  await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
  const appAddress = app.address();
  if (!appAddress || typeof appAddress === "string") throw new Error("no app listener");
  const gateway = createBrowserPreviewGateway({
    async request(_offer, message) {
      return (message as { type: string }).type === "amble.preview.open"
        ? { token: "token", expiresAt: Date.now() + 60000 }
        : { active: true };
    },
    async stream() {
      return connect(appAddress.port, "127.0.0.1");
    },
  });
  const server = http.createServer((req, res) => void gateway.handle(req, res, () => res.end()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no gateway listener");
  const origin = `http://localhost:${address.port}`;
  const control = async (body: unknown) =>
    (
      await fetch(`${origin}/__amble/preview`, {
        method: "POST",
        headers: { Origin: origin, "X-Amble-Preview-Control": "1" },
        body: JSON.stringify(body),
      })
    ).json();
  try {
    const viewer = await control({ operation: "open", input });
    const url = new URL(viewer.url);
    const request = (path: string, document = false) =>
      new Promise<{ status: number | undefined; text: string }>((resolve, reject) => {
        http
          .get(
            {
              hostname: "127.0.0.1",
              port: url.port,
              path,
              headers: { Host: url.host, ...(document ? { "Sec-Fetch-Dest": "iframe" } : {}) },
            },
            (response) => {
              let text = "";
              response.on("data", (chunk) => (text += chunk));
              response.on("end", () => resolve({ status: response.statusCode, text }));
              response.on("error", reject);
            },
          )
          .on("error", reject);
      });
    expect((await request("/")).text).toBe("App remains interactive");
    expect(await control({ operation: "state", viewerId: viewer.viewerId })).toMatchObject({
      state: "ready",
    });
    expect((await request("/broken")).status).toBe(502);
    expect(await control({ operation: "state", viewerId: viewer.viewerId })).toMatchObject({
      state: "ready",
    });
    expect((await request("/another-request")).text).toBe("App remains interactive");
    expect((await request("/broken", true)).status).toBe(502);
    expect(await control({ operation: "state", viewerId: viewer.viewerId })).toMatchObject({
      state: "error",
    });
  } finally {
    gateway.close();
    server.closeAllConnections();
    app.closeAllConnections();
    await Promise.all([
      new Promise<void>((resolve) => server.close(() => resolve())),
      new Promise<void>((resolve) => app.close(() => resolve())),
    ]);
  }
});

test("tester enrollment and viewing omit remote authority and retain revocation and origin checks", async () => {
  let revoked = false;
  const messages: unknown[] = [];
  const gateway = createBrowserPreviewGateway({
    async request(_offer, message) {
      messages.push(message);
      const type = (message as { type: string }).type;
      if (revoked) return { type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" };
      if (type === "amble.preview.enroll")
        return { id: "viewer", label: "App", credential: "tester-secret" };
      if (type === "amble.preview.open") return { token: "token", expiresAt: Date.now() + 60000 };
      return { active: true };
    },
    async stream() {
      throw new Error("not used");
    },
  });
  const server = http.createServer((req, res) => void gateway.handle(req, res, () => res.end()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no listener");
  const origin = `http://localhost:${address.port}`;
  const request = async (body: unknown, originHeader = origin) =>
    fetch(`${origin}/__amble/preview`, {
      method: "POST",
      headers: { Origin: originHeader, "X-Amble-Preview-Control": "1" },
      body: JSON.stringify(body),
    });
  try {
    const enroll = { operation: "enroll", input: { code: "fixture", offer: input.offer } };
    expect((await request(enroll, "https://untrusted.example")).status).toBe(403);
    expect(messages).toEqual([]);
    // One-shot enrollment cannot bypass the profile's channel-bound identity proof.
    expect((await request(enroll)).status).toBe(403);
    expect(messages).toEqual([]);
    expect((await request({ operation: "open-tester", input })).status).toBe(403);
    const open = {
      operation: "open-tester",
      input: { offer: input.offer, credential: "tester-secret" },
    };
    const viewer = await (await request(open)).json();
    expect(viewer.viewerId).toBeTypeOf("string");
    expect(messages).toContainEqual({
      type: "amble.preview.open",
      credential: "tester-secret",
      remote: undefined,
    });
    revoked = true;
    await expect
      .poll(
        async () =>
          (await (await request({ operation: "state", viewerId: viewer.viewerId })).json()).code,
      )
      .toBe("PREVIEW_ACCESS_DENIED");
    expect((await request(open)).status).toBe(403);
  } finally {
    gateway.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("transient lease status failures keep the browser viewer while terminal denial still closes", async () => {
  let statusCalls = 0;
  let failures = 2;
  let revoked = false;
  const gateway = createBrowserPreviewGateway({
    async request(_offer, message) {
      const type = (message as { type: string }).type;
      if (type === "amble.preview.open")
        return { token: "fixture-token", expiresAt: Date.now() + 60000 };
      if (type === "amble.preview.status") {
        statusCalls++;
        if (revoked) return { type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" };
        if (failures > 0) {
          failures--;
          throw new Error("transient probe failure");
        }
        return { active: true };
      }
      return { closed: true };
    },
    async stream() {
      throw new Error("not used");
    },
  });
  const server = http.createServer((req, res) => void gateway.handle(req, res, () => res.end()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture listener unavailable");
  const origin = `http://localhost:${address.port}`;
  const request = async (body: unknown) => {
    const response = await fetch(`${origin}/__amble/preview`, {
      method: "POST",
      headers: {
        Host: `localhost:${address.port}`,
        Origin: origin,
        "X-Amble-Preview-Control": "1",
      },
      body: JSON.stringify(body),
    });
    return response.json();
  };
  try {
    const viewer = await request({ operation: "open", input });
    expect(viewer.viewerId, JSON.stringify(viewer)).toBeTypeOf("string");
    // Two transient failures followed by recovery: the viewer survives.
    await expect.poll(() => statusCalls, { timeout: 6000 }).toBeGreaterThanOrEqual(3);
    expect(await request({ operation: "state", viewerId: viewer.viewerId })).toEqual({
      state: "loading",
      code: undefined,
    });
    // A genuine denial still ends the viewer immediately with its code.
    revoked = true;
    await expect
      .poll(() => request({ operation: "state", viewerId: viewer.viewerId }), { timeout: 6000 })
      .toEqual({ state: "disconnected", code: "PREVIEW_ACCESS_DENIED" });
  } finally {
    gateway.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}, 15000);

test("an idle-stopped app ends the connected viewer with a restart reason", async () => {
  const gateway = createBrowserPreviewGateway({
    async request(_offer, message) {
      const type = (message as { type: string }).type;
      if (type === "amble.preview.open")
        return { token: "fixture-token", expiresAt: Date.now() + 60000 };
      if (type === "amble.preview.status") return { active: true };
      if (type === "amble.preview.idle-status") return { active: true, appRunning: false };
      return { closed: true };
    },
    async stream() {
      throw new Error("not used");
    },
  });
  const server = http.createServer((req, res) => void gateway.handle(req, res, () => res.end()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture listener unavailable");
  const origin = `http://localhost:${address.port}`;
  const request = async (body: unknown) => {
    const response = await fetch(`${origin}/__amble/preview`, {
      method: "POST",
      headers: { Origin: origin, "X-Amble-Preview-Control": "1" },
      body: JSON.stringify(body),
    });
    return response.json();
  };
  try {
    const viewer = await request({ operation: "open", input });
    await expect
      .poll(() => request({ operation: "state", viewerId: viewer.viewerId }), { timeout: 6000 })
      .toMatchObject({ state: "disconnected", code: "PREVIEW_APP_STOPPED" });
  } finally {
    gateway.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}, 10000);

test("a failed idle stop keeps the viewer connected and permits Keep running", async () => {
  const deadline = Date.now() - 1000;
  const extended = Date.now() + 300000;
  const gateway = createBrowserPreviewGateway({
    async request(_offer, message) {
      const type = (message as { type: string }).type;
      if (type === "amble.preview.open")
        return { token: "fixture-token", expiresAt: Date.now() + 60000 };
      if (type === "amble.preview.status") return { active: true };
      if (type === "amble.preview.idle-status")
        return { active: true, appRunning: true, idleDeadlineAt: deadline, idleStopFailed: true };
      if (type === "amble.preview.keep-running") return { active: true, idleDeadlineAt: extended };
      return { closed: true };
    },
    async stream() {
      throw new Error("not used");
    },
  });
  const server = http.createServer((req, res) => void gateway.handle(req, res, () => res.end()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture listener unavailable");
  const origin = `http://localhost:${address.port}`;
  const request = async (body: unknown) => {
    const response = await fetch(`${origin}/__amble/preview`, {
      method: "POST",
      headers: { Origin: origin, "X-Amble-Preview-Control": "1" },
      body: JSON.stringify(body),
    });
    return response.json();
  };
  try {
    const viewer = await request({ operation: "open", input });
    await expect
      .poll(() => request({ operation: "state", viewerId: viewer.viewerId }), { timeout: 6000 })
      .toMatchObject({ state: "loading", idleStopFailed: true });
    await expect(
      request({ operation: "keep-running", viewerId: viewer.viewerId }),
    ).resolves.toMatchObject({ idleDeadlineAt: extended });
    await expect(request({ operation: "state", viewerId: viewer.viewerId })).resolves.toMatchObject(
      { state: "loading", idleStopFailed: false },
    );
  } finally {
    gateway.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}, 10000);

test("repeated lease status failures end the browser viewer as disconnected", async () => {
  let statusCalls = 0;
  const gateway = createBrowserPreviewGateway({
    async request(_offer, message) {
      const type = (message as { type: string }).type;
      if (type === "amble.preview.open")
        return { token: "fixture-token", expiresAt: Date.now() + 60000 };
      if (type === "amble.preview.status") {
        statusCalls++;
        throw new Error("transient probe failure");
      }
      return { closed: true };
    },
    async stream() {
      throw new Error("not used");
    },
  });
  const server = http.createServer((req, res) => void gateway.handle(req, res, () => res.end()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture listener unavailable");
  const origin = `http://localhost:${address.port}`;
  const request = async (body: unknown) => {
    const response = await fetch(`${origin}/__amble/preview`, {
      method: "POST",
      headers: {
        Host: `localhost:${address.port}`,
        Origin: origin,
        "X-Amble-Preview-Control": "1",
      },
      body: JSON.stringify(body),
    });
    return response.json();
  };
  try {
    const viewer = await request({ operation: "open", input });
    expect(viewer.viewerId, JSON.stringify(viewer)).toBeTypeOf("string");
    // Only repeated consecutive failures surface PREVIEW_DISCONNECTED.
    await expect
      .poll(() => request({ operation: "state", viewerId: viewer.viewerId }), { timeout: 9000 })
      .toEqual({ state: "disconnected", code: "PREVIEW_DISCONNECTED" });
    // The retry budget is bounded: the closed viewer schedules no more probes.
    expect(statusCalls).toBe(5);
  } finally {
    gateway.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}, 15000);

test("loopback proxy hosts are accepted while public hosts stay denied", async () => {
  const gateway = createBrowserPreviewGateway({
    async request() {
      return { active: true };
    },
    async stream() {
      throw new Error("not used");
    },
  });
  const server = http.createServer((req, res) => void gateway.handle(req, res, () => res.end()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture listener unavailable");
  const control = (host: string) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = http.request(
        {
          hostname: "127.0.0.1",
          port: address.port,
          path: "/__amble/preview",
          method: "POST",
          headers: {
            Host: host,
            Origin: `http://${host}`,
            "Content-Type": "application/json",
            "X-Amble-Preview-Control": "1",
          },
        },
        (response) => {
          let body = "";
          response.on("data", (chunk) => (body += chunk));
          response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
        },
      );
      req.on("error", reject);
      req.end(JSON.stringify({ operation: "state", viewerId: "a".repeat(48) }));
    });
  try {
    const proxy = await control(`studio.localhost:${address.port}`);
    expect(proxy.status, proxy.body).toBe(200);
    expect((await control(`attacker.example:${address.port}`)).status).toBe(403);
    expect((await control(`notlocalhost:${address.port}`)).status).toBe(403);
  } finally {
    gateway.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test.each(["poll", "stream-close"])(
  "active browser preview preserves paid denial after %s",
  async (mode) => {
    let paid = true;
    let closed: ((code: number) => void) | undefined;
    let stream: Duplex | undefined;
    const gateway = createBrowserPreviewGateway({
      async request(_offer, message) {
        const type = (message as { type: string }).type;
        if (type === "amble.preview.close") return { closed: true };
        if (!paid) return denied;
        if (type === "amble.preview.open")
          return { token: "fixture-token", expiresAt: Date.now() + 60000 };
        return { active: true };
      },
      async stream(_offer, _credential, _token, onClose) {
        closed = onClose;
        stream = new Duplex({
          read() {},
          write(_chunk, _encoding, callback) {
            callback();
          },
        });
        Object.assign(stream, {
          setTimeout: () => stream,
          setNoDelay: () => stream,
          setKeepAlive: () => stream,
        });
        return stream;
      },
    });
    const server = http.createServer((req, res) => void gateway.handle(req, res, () => res.end()));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("fixture listener unavailable");
    const origin = `http://localhost:${address.port}`;
    const request = async (body: unknown) => {
      const response = await fetch(`${origin}/__amble/preview`, {
        method: "POST",
        headers: {
          Host: `localhost:${address.port}`,
          Origin: origin,
          "X-Amble-Preview-Control": "1",
        },
        body: JSON.stringify(body),
      });
      return response.json();
    };
    let pending: http.ClientRequest | undefined;
    try {
      const viewer = await request({ operation: "open", input });
      expect(viewer.viewerId, JSON.stringify(viewer)).toBeTypeOf("string");
      if (mode === "stream-close") {
        const url = new URL(viewer.url);
        pending = http.get({ hostname: "127.0.0.1", port: url.port, headers: { Host: url.host } });
        pending.on("error", () => {});
        await expect.poll(() => Boolean(closed)).toBe(true);
      }
      paid = false;
      closed?.(4003);
      await expect
        .poll(async () => request({ operation: "state", viewerId: viewer.viewerId }), {
          timeout: 4000,
        })
        .toEqual({
          state: "disconnected",
          code: "PREVIEW_PAID_REQUIRED",
        });
      if (stream) expect(stream.destroyed).toBe(true);
      expect(await request({ operation: "open", input })).toEqual({
        code: "PREVIEW_PAID_REQUIRED",
      });
      await request({ operation: "close", viewerId: viewer.viewerId });
      expect(await request({ operation: "state", viewerId: viewer.viewerId })).toEqual({
        state: "disconnected",
        code: "PREVIEW_DISCONNECTED",
      });
    } finally {
      pending?.destroy();
      gateway.close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
);
