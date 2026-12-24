import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deviceSignInFromEnv } from "../../connections/connectors/device-sign-in.js";
import { ConnectorsService } from "../../connections/connectors/service.js";
import { ConnectorAccountStore } from "../../connections/connectors/store.js";
import type { GuardedFetch, GuardedResponse } from "./network.js";
import { McpOauthService } from "./service.js";
import { McpOauthStore } from "./store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

const NAME = "amble-connector-github";
const SERVER = "https://api.githubcopilot.com/mcp/";
const client = deviceSignInFromEnv({ AMBLE_GITHUB_APP_CLIENT_ID: "Iv23liTest" })("github")!.client;
const EIGHT_HOURS = 8 * 3600;

const json = (value: unknown, status = 200): GuardedResponse => ({
  status,
  headers: {},
  body: JSON.stringify(value),
});
const code = json({
  device_code: "device-secret",
  user_code: "WDJB-MJHT",
  verification_uri: "https://github.com/login/device",
  expires_in: 900,
  interval: 5,
});
const tokens = (access: string, refresh: string) =>
  json({
    access_token: access,
    refresh_token: refresh,
    token_type: "bearer",
    expires_in: EIGHT_HOURS,
  });
type Answer = GuardedResponse | Error;

function setup(answers: Answer[]) {
  const home = createTempDirSync("amble-device-", { cleanup: "manual" });
  homes.push(home);
  const store = new McpOauthStore(path.join(home, "tokens.json"));
  let now = 1_700_000_000_000;
  const queue = [...answers];
  const calls: { url: string; form: URLSearchParams }[] = [];
  const waits: number[] = [];
  const fetch: GuardedFetch = async (url, options) => {
    calls.push({ url, form: new URLSearchParams(String(options?.body ?? "")) });
    const answer = queue.shift() ?? json({ error: "authorization_pending" });
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const openUrl = vi.fn(async () => undefined);
  const service = new McpOauthService({
    store,
    openUrl,
    fetch,
    now: () => now,
    sleep: async (ms) => {
      waits.push(ms);
      now += ms;
      await new Promise((resolve) => setTimeout(resolve, 1));
    },
  });
  return {
    service,
    store,
    calls,
    waits,
    openUrl,
    queue,
    advance: (ms: number) => {
      now += ms;
    },
    start: () => service.startDevice({ name: NAME, serverUrl: SERVER, client }),
    settled: () =>
      vi.waitFor(async () => {
        const status = await service.status(NAME);
        expect(status.state).not.toBe("pending");
        return status;
      }),
  };
}

describe("device sign-in", () => {
  it("is offered only for GitHub and only once a client ID is set", () => {
    expect(deviceSignInFromEnv({}, {})("github")).toBeNull();
    expect(deviceSignInFromEnv({}, { githubAppClientId: "Iv23liBuild" })("github")?.client).toEqual(
      expect.objectContaining({ clientId: "Iv23liBuild" }),
    );
    const configured = deviceSignInFromEnv({
      AMBLE_GITHUB_APP_CLIENT_ID: "Iv23liTest",
      AMBLE_GITHUB_APP_SLUG: "amble-test",
    });
    expect(configured("github")?.installUrl).toBe(
      "https://github.com/apps/amble-test/installations/new",
    );
    expect(configured("notion")).toBeNull();
  });

  it("shows the code, polls until the person approves, and stores a renewable token", async () => {
    const t = setup([code, json({ error: "authorization_pending" }), tokens("ghu_a", "ghr_a")]);
    expect(await t.start()).toEqual({ state: "pending" });
    expect(t.service.devicePrompt(NAME)).toMatchObject({
      userCode: "WDJB-MJHT",
      verificationUri: "https://github.com/login/device",
    });
    expect(JSON.stringify(t.service.devicePrompt(NAME))).not.toContain("device-secret");
    expect((await t.settled()).state).toBe("connected");
    expect(t.service.devicePrompt(NAME)).toBeNull();
    expect(t.openUrl).not.toHaveBeenCalled();
    expect(await t.store.get(NAME)).toMatchObject({
      grant: "device",
      clientId: "Iv23liTest",
      accessToken: "ghu_a",
      refreshToken: "ghr_a",
    });
    expect((await t.store.get(NAME))?.clientSecret).toBeUndefined();
  });

  it("keeps polling through a network failure and backs off on slow_down", async () => {
    const t = setup([
      code,
      new Error("offline"),
      json({ error: "slow_down" }),
      tokens("ghu_a", "ghr_a"),
    ]);
    await t.start();
    expect((await t.settled()).state).toBe("connected");
    expect(t.waits.slice(0, 3)).toEqual([5000, 5000, 10000]);
  });

  it.each([
    ["access_denied", "MCP_OAUTH_DENIED"],
    ["expired_token", "MCP_OAUTH_EXPIRED"],
    ["device_flow_disabled", "MCP_OAUTH_TOKEN_FAILED"],
  ])("ends on %s", async (error, expected) => {
    const t = setup([code, json({ error })]);
    await t.start();
    expect(await t.settled()).toEqual({ state: "failed", code: expected });
    expect(await t.store.get(NAME)).toBeNull();
  });

  it("stops at the code's expiry without the server saying so", async () => {
    const t = setup([code]);
    await t.start();
    t.advance(900_000);
    expect(await t.settled()).toEqual({ state: "failed", code: "MCP_OAUTH_EXPIRED" });
  });

  it("fails without showing a code when the code request is refused", async () => {
    const t = setup([json({ error: "Not Found" }, 404)]);
    expect(await t.start()).toEqual({ state: "failed", code: "MCP_OAUTH_DISCOVERY_FAILED" });
    expect(t.service.devicePrompt(NAME)).toBeNull();
  });

  it("stores nothing when disconnected while waiting", async () => {
    const t = setup([code]);
    await t.start();
    await t.service.disconnect(NAME);
    t.queue.push(tokens("ghu_late", "ghr_late"));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(await t.store.get(NAME)).toBeNull();
    expect(t.service.devicePrompt(NAME)).toBeNull();
  });
});

describe("GitHub connector with device sign-in", () => {
  function connectors(env: NodeJS.ProcessEnv) {
    const t = setup([code]);
    const home = homes.at(-1)!;
    let servers: Record<string, unknown> = {};
    const service = new ConnectorsService({
      accounts: new ConnectorAccountStore(path.join(home, "accounts.json")),
      oauth: t.service,
      deviceSignIn: deviceSignInFromEnv(env),
      registry: {
        read: () => servers as never,
        write: (write) => {
          servers = { ...servers, ...write.servers };
          return { ok: true } as never;
        },
      },
    });
    const github = async () =>
      (await service.catalog()).find((row) => row.definition.id === "github")!.account;
    return { service, github, oauth: t.service };
  }

  it("says nothing about it while no client ID is set, and refuses the request", async () => {
    const { service, github } = connectors({});
    expect((await github()).deviceSignIn).toBeUndefined();
    await expect(service.connect({ connectorId: "github", deviceSignIn: true })).rejects.toThrow();
  });

  it("offers it once configured and reports the code while waiting", async () => {
    const { service, github, oauth } = connectors({ AMBLE_GITHUB_APP_CLIENT_ID: "Iv23liTest" });
    expect((await github()).deviceSignIn).toEqual({});
    const result = await service.connect({ connectorId: "github", deviceSignIn: true });
    expect(result.account).toMatchObject({
      state: "pending",
      deviceSignIn: { prompt: { userCode: "WDJB-MJHT" } },
    });
    oauth.dispose();
  });
});

describe("device token renewal", () => {
  async function connected() {
    const t = setup([code, tokens("ghu_a", "ghr_a")]);
    await t.start();
    await t.settled();
    t.calls.length = 0;
    return t;
  }

  it("renews with the client ID alone and keeps the rotated refresh token", async () => {
    const t = await connected();
    t.advance(EIGHT_HOURS * 1000);
    t.queue.push(tokens("ghu_b", "ghr_b"));
    expect(await t.service.authorizationHeader(NAME)).toBe("Bearer ghu_b");
    expect(t.calls).toHaveLength(1);
    expect(Object.fromEntries(t.calls[0]!.form)).toEqual({
      client_id: "Iv23liTest",
      grant_type: "refresh_token",
      refresh_token: "ghr_a",
    });
    expect(await t.store.get(NAME)).toMatchObject({ grant: "device", refreshToken: "ghr_b" });
  });

  it("sends one renewal for concurrent callers, because the refresh token is single use", async () => {
    const t = await connected();
    t.advance(EIGHT_HOURS * 1000);
    t.queue.push(tokens("ghu_b", "ghr_b"));
    expect(
      await Promise.all([t.service.authorizationHeader(NAME), t.service.authorizationHeader(NAME)]),
    ).toEqual(["Bearer ghu_b", "Bearer ghu_b"]);
    expect(t.calls).toHaveLength(1);
  });

  it.each<[string, Answer]>([
    ["a dropped connection", new Error("offline")],
    ["a 429", json({}, 429)],
    ["a 503", json({}, 503)],
    ["an unreadable page", { status: 200, headers: {}, body: "<html>" }],
  ])("does not ask to sign in again after %s", async (_name, answer) => {
    const t = await connected();
    t.advance(EIGHT_HOURS * 1000);
    t.queue.push(answer);
    expect(await t.service.authorizationHeader(NAME)).toBeNull();
    expect((await t.service.status(NAME)).state).toBe("connected");
    t.queue.push(tokens("ghu_b", "ghr_b"));
    expect(await t.service.authorizationHeader(NAME)).toBe("Bearer ghu_b");
  });

  it("keeps using a token that has not expired yet while renewal is unavailable", async () => {
    const t = await connected();
    t.advance(EIGHT_HOURS * 1000 - 30_000);
    t.queue.push(new Error("offline"));
    expect(await t.service.authorizationHeader(NAME)).toBe("Bearer ghu_a");
  });

  it("asks to sign in again when GitHub rejects the refresh token", async () => {
    const t = await connected();
    t.advance(EIGHT_HOURS * 1000);
    t.queue.push(json({ error: "bad_refresh_token" }));
    expect(await t.service.authorizationHeader(NAME)).toBeNull();
    expect(await t.service.status(NAME)).toEqual({ state: "needs-sign-in" });
  });
});
