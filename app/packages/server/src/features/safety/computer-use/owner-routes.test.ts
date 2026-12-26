import http from "node:http";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import express from "express";
import pino from "pino";
import { expect, test, vi } from "vitest";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import { createComputerUseRoutes, refuseOwnerWritesWhileAmbleControlled } from "./owner-routes.js";
import type { TalkService } from "./talk.js";
import { createBotComputerAccess } from "./bot-access.js";
import { ComputerUseService } from "./service.js";
import type { ComputerUseSettings } from "./settings.js";

const logger = pino({ level: "silent" });

interface Harness {
  request: (
    body: unknown,
    target?: { method: "GET" | "POST"; path: string },
  ) => Promise<{ status: number; body: string }>;
  close: () => Promise<void>;
  parsed: { count: number };
  saveSettings: ReturnType<typeof vi.fn>;
  service: ComputerUseService;
}

async function startHarness(
  tcp: boolean,
  options: { onBotSwitchedOff?: (agentId: string) => void; talk?: TalkService } = {},
): Promise<Harness> {
  let settings: ComputerUseSettings = { enabled: false, appAllowlist: [] };
  const saveSettings = vi.fn((next: ComputerUseSettings) => {
    settings = next;
  });
  const service = new ComputerUseService({
    readSettings: () => settings,
    logger,
    resolveLaunch: () => null,
  });
  const parsed = { count: 0 };
  const app = express();
  app.use("/api/computer-use", requirePreviewLocalOwner);
  app.use(
    express.json({
      verify: () => {
        parsed.count++;
      },
    }),
  );
  app.use(
    "/api/computer-use",
    createComputerUseRoutes({
      service,
      saveSettings,
      bots: createBotComputerAccess(
        path.join(os.tmpdir(), `amble-bots-${randomUUID()}.json`),
        "win32",
      ),
      listBotChoices: async () => [],
      listInstalledApps: async () => ["Finder", "TextEdit"],
      ...(options.onBotSwitchedOff ? { onBotSwitchedOff: options.onBotSwitchedOff } : {}),
      ...(options.talk ? { talk: options.talk } : {}),
    }),
  );
  const server = http.createServer(app);
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-cu-${randomUUID()}`
      : path.join(os.tmpdir(), `amble-cu-${randomUUID()}.sock`);
  await new Promise<void>((resolve) =>
    tcp ? server.listen(0, "127.0.0.1", resolve) : server.listen(socketPath, resolve),
  );
  const connection = tcp
    ? { host: "127.0.0.1", port: (server.address() as import("node:net").AddressInfo).port }
    : { socketPath };
  return {
    parsed,
    saveSettings,
    service,
    request: (body, target = { method: "POST", path: "" }) =>
      new Promise((resolve, reject) => {
        const request = http.request(
          {
            ...connection,
            path: `/api/computer-use${target.path}`,
            method: target.method,
            agent: false,
            headers: { "content-type": "application/json" },
          },
          (response) => {
            let data = "";
            response.on("data", (chunk) => {
              data += chunk;
            });
            response.on("end", () => resolve({ status: response.statusCode!, body: data }));
          },
        );
        request.on("error", reject);
        request.end(JSON.stringify(body));
      }),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test("computer-use settings are host-local only and parsed only on local IPC", async () => {
  for (const tcp of [false, true]) {
    const harness = await startHarness(tcp);
    try {
      const response = await harness.request({
        enabled: true,
        appAllowlist: ["TextEdit"],
      });
      if (tcp) {
        expect(response.status).toBe(403);
        expect(JSON.parse(response.body)).toEqual({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
        expect(harness.parsed.count).toBe(0);
        expect(harness.saveSettings).not.toHaveBeenCalled();
      } else {
        expect(response.status).toBe(200);
        expect(JSON.parse(response.body)).toEqual({
          enabled: true,
          appAllowlist: ["TextEdit"],
          ambleControl: { enabled: false, mode: "ask", bots: false },
          helperInstalled: false,
          supported: true,
        });
        expect(harness.parsed.count).toBe(1);
        expect(harness.saveSettings).toHaveBeenCalledWith({
          enabled: true,
          appAllowlist: ["TextEdit"],
          ambleControl: { enabled: false, mode: "ask", bots: false },
        });
      }
    } finally {
      await harness.close();
    }
  }
});

test("installed app list is host-local only", async () => {
  for (const tcp of [false, true]) {
    const harness = await startHarness(tcp);
    try {
      const response = await harness.request(undefined, { method: "GET", path: "/apps" });
      if (tcp) {
        expect(response.status).toBe(403);
      } else {
        expect(response.status).toBe(200);
        expect(JSON.parse(response.body)).toEqual({ apps: ["Finder", "TextEdit"] });
      }
    } finally {
      await harness.close();
    }
  }
});

test("computer-use setter normalizes duplicates and bounds before persisting", async () => {
  const harness = await startHarness(false);
  try {
    const response = await harness.request({
      enabled: true,
      appAllowlist: ["TextEdit", " textedit ", "Google Chrome"],
    });
    expect(response.status).toBe(200);
    expect(harness.saveSettings).toHaveBeenCalledWith({
      enabled: true,
      appAllowlist: ["TextEdit", "Google Chrome"],
      ambleControl: { enabled: false, mode: "ask", bots: false },
    });
  } finally {
    await harness.close();
  }
});

test("computer-use setter rejects an unknown field instead of ignoring it", async () => {
  const harness = await startHarness(false);
  try {
    const response = await harness.request({ enabled: true, allowAll: true });
    expect(response.status).toBe(400);
    expect(JSON.parse(response.body)).toEqual({ code: "COMPUTER_USE_REQUEST_INVALID" });
    expect(harness.saveSettings).not.toHaveBeenCalled();
  } finally {
    await harness.close();
  }
});

test("switching a Bot off withdraws what it already asked for", async () => {
  const onBotSwitchedOff = vi.fn();
  const harness = await startHarness(false, { onBotSwitchedOff });
  try {
    const on = await harness.request(
      { agentId: "bot-1", enabled: true },
      { method: "POST", path: "/bots" },
    );
    expect(on.status).toBe(200);
    expect(onBotSwitchedOff).not.toHaveBeenCalled();
    const off = await harness.request(
      { agentId: "bot-1", enabled: false },
      { method: "POST", path: "/bots" },
    );
    expect(off.status).toBe(200);
    expect(onBotSwitchedOff).toHaveBeenCalledExactlyOnceWith("bot-1");
  } finally {
    await harness.close();
  }
});

test("computer-use setter rejects a non-boolean enable", async () => {
  const harness = await startHarness(false);
  try {
    const response = await harness.request({ enabled: "yes" });
    expect(response.status).toBe(400);
    expect(harness.saveSettings).not.toHaveBeenCalled();
  } finally {
    await harness.close();
  }
});

test("the owner turns Amble control on through the local route, and only asking is stored", async () => {
  const harness = await startHarness(false);
  try {
    const response = await harness.request({
      enabled: true,
      appAllowlist: ["Amble"],
      ambleControl: { enabled: true, mode: "allowed_apps", bots: false },
    });
    expect(response.status).toBe(200);
    expect(JSON.parse(response.body).ambleControl).toEqual({
      enabled: true,
      mode: "ask",
      bots: false,
    });
    expect(harness.saveSettings).toHaveBeenCalledWith({
      enabled: true,
      appAllowlist: ["Amble"],
      ambleControl: { enabled: true, mode: "ask", bots: false },
    });
  } finally {
    await harness.close();
  }
});

test("a write from an older client keeps the owner's Amble choice", async () => {
  const harness = await startHarness(false);
  try {
    await harness.request({
      enabled: true,
      ambleControl: { enabled: true, mode: "ask" },
    });
    await harness.request({ enabled: true, appAllowlist: ["TextEdit"] });
    expect(harness.saveSettings).toHaveBeenLastCalledWith({
      enabled: true,
      appAllowlist: ["TextEdit"],
      ambleControl: { enabled: true, mode: "ask", bots: false },
    });
  } finally {
    await harness.close();
  }
});

test("the Amble setter rejects an unknown mode and extra keys", async () => {
  const harness = await startHarness(false);
  try {
    for (const ambleControl of [
      { enabled: true, mode: "always" },
      { enabled: true, mode: "ask", extra: 1 },
      { enabled: "yes", mode: "ask" },
    ]) {
      const response = await harness.request({ enabled: true, ambleControl });
      expect(response.status).toBe(400);
    }
    expect(harness.saveSettings).not.toHaveBeenCalled();
  } finally {
    await harness.close();
  }
});

test("the Amble setter is not reachable from a TCP peer", async () => {
  const harness = await startHarness(true);
  try {
    const response = await harness.request({
      enabled: true,
      ambleControl: { enabled: true, mode: "allowed_apps" },
    });
    expect(response.status).toBe(403);
    expect(harness.saveSettings).not.toHaveBeenCalled();
  } finally {
    await harness.close();
  }
});

test("a write that widens Amble control is refused while an agent is acting on Amble", async () => {
  const harness = await startHarness(false);
  try {
    await harness.request({ enabled: true, ambleControl: { enabled: true, mode: "ask" } });
    harness.saveSettings.mockClear();
    vi.spyOn(harness.service, "isAmbleUnderControl").mockReturnValue(true);

    for (const body of [
      { enabled: true, appAllowlist: ["Terminal"] },
      { enabled: true, appAllowlist: ["Amble"] },
      { enabled: true, ambleControl: { enabled: true, mode: "ask", bots: true } },
    ]) {
      const widen = await harness.request(body);
      expect(widen.status).toBe(409);
      expect(JSON.parse(widen.body)).toEqual({ code: "COMPUTER_USE_AMBLE_CONTROL_ACTIVE" });
    }

    const bot = await harness.request(
      { agentId: "bot-1", enabled: true },
      { method: "POST", path: "/bots" },
    );
    expect(bot.status).toBe(409);
    const remote = await harness.request(
      { enabled: true },
      { method: "POST", path: "/remote-desktop" },
    );
    expect(remote.status).toBe(409);
    expect(harness.saveSettings).not.toHaveBeenCalled();
  } finally {
    await harness.close();
  }
});

test("narrowing Amble control is always allowed, even while an agent is acting on Amble", async () => {
  const harness = await startHarness(false);
  try {
    await harness.request({
      enabled: true,
      ambleControl: { enabled: true, mode: "allowed_apps" },
    });
    vi.spyOn(harness.service, "isAmbleUnderControl").mockReturnValue(true);
    const off = await harness.request({
      enabled: true,
      ambleControl: { enabled: false, mode: "allowed_apps" },
    });
    expect(off.status).toBe(200);
    const all = await harness.request({ enabled: false });
    expect(all.status).toBe(200);
  } finally {
    await harness.close();
  }
});

test("the owner turns the Bots switch on through the local route, and an older write keeps it", async () => {
  const harness = await startHarness(false);
  try {
    const on = await harness.request({
      enabled: true,
      ambleControl: { enabled: true, mode: "ask", bots: true },
    });
    expect(on.status).toBe(200);
    expect(JSON.parse(on.body).ambleControl).toEqual({ enabled: true, mode: "ask", bots: true });
    // A client that does not send `bots` keeps the owner's choice.
    await harness.request({ enabled: true, ambleControl: { enabled: true, mode: "allowed_apps" } });
    expect(harness.saveSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        ambleControl: { enabled: true, mode: "ask", bots: true },
      }),
    );
  } finally {
    await harness.close();
  }
});

test("the Bots switch is not writable from a TCP peer", async () => {
  const harness = await startHarness(true);
  try {
    const response = await harness.request({
      enabled: true,
      ambleControl: { enabled: true, mode: "ask", bots: true },
    });
    expect(response.status).toBe(403);
    expect(harness.saveSettings).not.toHaveBeenCalled();
  } finally {
    await harness.close();
  }
});

test("turning the Bots switch on is refused while an agent is acting on Amble, turning it off is not", async () => {
  const harness = await startHarness(false);
  try {
    await harness.request({
      enabled: true,
      ambleControl: { enabled: true, mode: "ask", bots: false },
    });
    vi.spyOn(harness.service, "isAmbleUnderControl").mockReturnValue(true);
    const widen = await harness.request({
      enabled: true,
      ambleControl: { enabled: true, mode: "ask", bots: true },
    });
    expect(widen.status).toBe(409);
    expect(JSON.parse(widen.body)).toEqual({ code: "COMPUTER_USE_AMBLE_CONTROL_ACTIVE" });
    vi.spyOn(harness.service, "isAmbleUnderControl").mockReturnValue(false);
    await harness.request({
      enabled: true,
      ambleControl: { enabled: true, mode: "ask", bots: true },
    });
    vi.spyOn(harness.service, "isAmbleUnderControl").mockReturnValue(true);
    const narrow = await harness.request({
      enabled: true,
      ambleControl: { enabled: true, mode: "ask", bots: false },
    });
    expect(narrow.status).toBe(200);
  } finally {
    await harness.close();
  }
});

test("approving a Talk command is refused right after agent input, declining is not", async () => {
  const confirm = vi.fn(async () => ({ ok: true }));
  const harness = await startHarness(false, { talk: { confirm } as never });
  try {
    vi.spyOn(harness.service, "isAmbleUnderControl").mockReturnValue(true);
    const target = { method: "POST", path: "/talk/confirm" } as const;
    expect((await harness.request({ token: "t", approve: true }, target)).status).toBe(409);
    expect(confirm).not.toHaveBeenCalled();
    expect((await harness.request({ token: "t", approve: false }, target)).status).toBe(200);
    expect(confirm).toHaveBeenCalledExactlyOnceWith("t", false);
  } finally {
    await harness.close();
  }
});

test("other owner routes refuse writes, not reads, while an agent is driving Amble", () => {
  let driven = true;
  const guard = refuseOwnerWritesWhileAmbleControlled({ isAmbleUnderControl: () => driven });
  const run = (method: string) => {
    const next = vi.fn();
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    guard({ method } as never, res as never, next);
    return { passed: next.mock.calls.length === 1, status: res.status.mock.calls[0]?.[0] };
  };
  expect(run("GET")).toEqual({ passed: true, status: undefined });
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    expect(run(method)).toEqual({ passed: false, status: 409 });
  }
  driven = false;
  expect(run("POST")).toEqual({ passed: true, status: undefined });
});
