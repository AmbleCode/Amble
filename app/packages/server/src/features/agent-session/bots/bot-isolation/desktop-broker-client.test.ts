import { describe, expect, it } from "vitest";
import {
  chooseBotDesktopSession,
  createBrokerBotDesktopSession,
  resolveBotDesktopBrokerOrigin,
} from "./desktop-broker-client.js";

function client(
  reply: (url: string, init: RequestInit) => Response | Promise<Response>,
  token: string | null = "t".repeat(30),
) {
  const calls: Array<{ url: string; auth: string | null; body: unknown }> = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({
      url: String(url),
      auth: new Headers(init.headers).get("authorization"),
      body: JSON.parse(String(init.body)),
    });
    return reply(String(url), init);
  }) as unknown as typeof fetch;
  const session = createBrokerBotDesktopSession({
    origin: "https://control.example",
    accessToken: () => token,
    fetcher,
  });
  return { session, calls };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("broker bot desktop client", () => {
  it("sends the account bearer and the request, and maps a running status", async () => {
    const { session, calls } = client(() =>
      json({ kind: "status", status: { state: "running", sessionId: "m1" } }),
    );
    expect(await session.ensure("bot-a")).toEqual({
      ok: true,
      status: { state: "running", sessionId: "m1", previewEndpoint: "https://control.example" },
    });
    expect(calls[0]).toEqual({
      url: "https://control.example/v1/bot-desktops",
      auth: `Bearer ${"t".repeat(30)}`,
      body: { action: "ensure", botId: "bot-a" },
    });
  });

  it("maps gate reasons from the control service", async () => {
    const { session } = client(() =>
      json({
        kind: "status",
        status: { state: "unavailable", reason: "NO_CAPACITY", detail: "used" },
      }),
    );
    expect(await session.ensure("bot-a")).toEqual({
      ok: false,
      reason: "NO_CAPACITY",
      detail: "used",
    });
  });

  it("makes no request without a signed-in account", async () => {
    const { session, calls } = client(() => json({}), null);
    expect(await session.ensure("bot-a")).toMatchObject({ ok: false, reason: "NO_ENTITLEMENT" });
    expect(calls).toEqual([]);
  });

  it.each([
    [404, "NO_RUNTIME"],
    [401, "NO_ENTITLEMENT"],
    [403, "NO_ENTITLEMENT"],
    [500, "BACKEND_ERROR"],
  ] as const)("maps HTTP %i to %s", async (status, reason) => {
    const { session } = client(() => json({ error: "x" }, status));
    expect(await session.status("bot-a")).toMatchObject({ state: "unavailable", reason });
  });

  it("treats a malformed or hostile reply as unavailable, never as running", async () => {
    const { session } = client(() => json({ kind: "status", status: { state: "running" } }));
    expect(await session.status("bot-a")).toMatchObject({
      state: "unavailable",
      reason: "BACKEND_ERROR",
    });
    const network = client(() => {
      throw new Error("down");
    });
    expect(await network.session.preview("bot-a")).toBeNull();
    expect(await network.session.open("bot-a")).toMatchObject({
      ok: false,
      reason: "BACKEND_ERROR",
    });
  });

  it("returns the takeover url and a preview frame", async () => {
    const open = client(() =>
      json({ kind: "open", ok: true, url: "https://amble-desk-x.fly.dev/?t=abc", expiresAtMs: 5 }),
    );
    expect(await open.session.open("bot-a")).toEqual({
      ok: true,
      sessionId: "cloud",
      url: "https://amble-desk-x.fly.dev/?t=abc",
      expiresAtMs: 5,
    });
    const frame = client(() =>
      json({ kind: "preview", frame: { dataBase64: "AAAA", mimeType: "image/png" } }),
    );
    expect(await frame.session.preview("bot-a")).toEqual({
      dataBase64: "AAAA",
      mimeType: "image/png",
    });
  });
});

describe("resolveBotDesktopBrokerOrigin", () => {
  it("defaults, overrides, and refuses unsafe or empty values", () => {
    expect(resolveBotDesktopBrokerOrigin({})).toBe("https://amble-cloud-control.fly.dev");
    expect(
      resolveBotDesktopBrokerOrigin({ AMBLE_CLOUD_CONTROL_URL: "https://staging.example/" }),
    ).toBe("https://staging.example");
    expect(resolveBotDesktopBrokerOrigin({ AMBLE_CLOUD_CONTROL_URL: "" })).toBeNull();
    expect(
      resolveBotDesktopBrokerOrigin({ AMBLE_CLOUD_CONTROL_URL: "http://x.example/" }),
    ).toBeNull();
    expect(
      resolveBotDesktopBrokerOrigin({ AMBLE_CLOUD_CONTROL_URL: "https://u:p@x.example/" }),
    ).toBeNull();
  });
});

describe("broker bot desktop client: hostile replies", () => {
  it("refuses a takeover url that is not https", async () => {
    const { session } = client(() =>
      json({ kind: "open", ok: true, url: "javascript:alert(1)", expiresAtMs: 5 }),
    );
    expect(await session.open("bot-a")).toMatchObject({ ok: false, reason: "BACKEND_ERROR" });
    const http = client(() =>
      json({ kind: "open", ok: true, url: "http://x.example/", expiresAtMs: 5 }),
    );
    expect(await http.session.open("bot-a")).toMatchObject({ ok: false, reason: "BACKEND_ERROR" });
  });

  it("refuses an unknown reason", async () => {
    const { session } = client(() =>
      json({ kind: "status", status: { state: "unavailable", reason: "WHATEVER" } }),
    );
    expect(await session.status("bot-a")).toMatchObject({
      state: "unavailable",
      reason: "BACKEND_ERROR",
    });
  });
});

describe("a bot desktop on an Amble Cloud computer", () => {
  const token = "t".repeat(48);
  const env = {
    AMBLE_CLOUD_COMPUTER_ID: "computer-1",
    AMBLE_CLOUD_RUNTIME_URL: "https://control.test/v1/cloud-runtime/computer-1/heartbeat",
    AMBLE_CLOUD_RUNTIME_TOKEN: token,
  };

  it("asks the computer's own control route with its runtime token", async () => {
    const calls: Array<[string, RequestInit]> = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      calls.push([String(url), init]);
      return Response.json({ kind: "act", ok: true });
    }) as typeof fetch;
    try {
      const session = chooseBotDesktopSession({
        direct: undefined,
        env,
        accessToken: () => "account-token-must-not-be-used",
      });
      expect(await session?.act?.("bot-a", { type: "text", text: "hi" })).toBe(true);
    } finally {
      globalThis.fetch = original;
    }
    expect(calls).toHaveLength(1);
    expect(calls[0]![0]).toBe("https://control.test/v1/cloud-runtime/computer-1/bot-desktops");
    expect(new Headers(calls[0]![1].headers).get("authorization")).toBe(`Bearer ${token}`);
  });
});
