import { describe, expect, test } from "vitest";
import type { SongComputerAction } from "@getpaseo/protocol/song-computer";
import type { SongConnectionsRequest } from "@getpaseo/protocol/song-connections";
import { readTrackedPage } from "./access.js";
import {
  createBrowserRoute,
  createConnectionRoute,
  createSignInHandoff,
  normalizeSnapshot,
} from "./routes.js";

const signal = new AbortController().signal;
const URL_ = "https://app.example.org/orders";

function snapshotResult(text: string, url = URL_) {
  return {
    result: { command: "snapshot", url, snapshot: text, title: "t", truncated: false },
  } as never;
}

describe("normalizeSnapshot", () => {
  test("per-snapshot references and focus markers are not page content", () => {
    const a = '- heading "Orders" [level=1] [ref=e3]\n- link "Open" [ref=e9] [cursor=pointer]';
    const b = '- heading "Orders" [level=1] [ref=e41]\n- link "Open" [ref=e52] [cursor=pointer]';
    expect(normalizeSnapshot(a)).toBe(normalizeSnapshot(b));
    expect(normalizeSnapshot(a)).toContain('heading "Orders"');
  });
});

describe("browser route (the Bot's own granted browser, view only)", () => {
  const route = (
    action: (a: SongComputerAction) => Promise<unknown>,
    resolved: object | null = { access: "a" },
  ) =>
    createBrowserRoute({
      resolve: async () => resolved,
      action: async (_r, a) => action(a) as never,
    });

  test("sends only navigate and read, never an input", async () => {
    const sent: string[] = [];
    const read = route(async (a) => {
      sent.push(a.action);
      return a.action === "read" ? snapshotResult('- heading "Orders" [ref=e1]') : {};
    });
    const result = await read("bot-1", URL_, signal);
    expect(sent).toEqual(["navigate", "read"]);
    expect(result).toEqual({
      kind: "text",
      page: { url: URL_, text: 'heading "Orders"' },
    });
  });
  test("no enrolled Bot or no browser grant means this route has no access", async () => {
    expect(await route(async () => ({}), null)("bot-1", URL_, signal)).toEqual({ kind: "none" });
    const denied = route(async () => {
      throw new Error("SONG_COMPUTER_DENIED");
    });
    expect(await denied("bot-1", URL_, signal)).toEqual({ kind: "none" });
  });
  test("waits on approval, policy or a busy browser are reported and do not count", async () => {
    for (const code of [
      "SONG_COMPUTER_APPROVAL_REQUIRED",
      "SONG_COMPUTER_POLICY_DENIED",
      "SONG_COMPUTER_EGRESS_BLOCKED",
      "SONG_COMPUTER_BUSY",
    ]) {
      const failing = route(async () => {
        throw new Error(code);
      });
      expect(await failing("bot-1", URL_, signal)).toEqual({ kind: "error", code, counts: false });
    }
  });
  test("any other failure counts and keeps its code, not its message", async () => {
    const failing = route(async () => {
      throw new Error("boom with a secret token=abc");
    });
    expect(await failing("bot-1", URL_, signal)).toEqual({
      kind: "error",
      code: "SONG_COMPUTER_UNAVAILABLE",
      counts: true,
    });
  });
  test("an empty page is an empty source, not no change", async () => {
    const empty = route(async (a) => (a.action === "read" ? snapshotResult("   ") : {}));
    expect(await empty("bot-1", URL_, signal)).toMatchObject({
      kind: "error",
      code: "SONG_RESEARCH_EMPTY_SOURCE",
    });
  });
});

describe("connection route (existing connection read path)", () => {
  const target = { agentId: "bot-1", dotId: "d", workspaceId: "w" };
  const snapshot = (resourceCount: number, enabled = true) => ({
    type: "snapshot" as const,
    snapshot: {
      servers: [
        {
          name: "orders",
          transport: "http",
          supported: true,
          enabled,
          resourceCount,
          configRevision: "c".repeat(64),
          catalogRevision: 2,
          toolCount: 0,
          stale: false,
        },
      ],
    },
  });
  const catalog = (uri: string, enabled = true) => ({
    type: "catalog" as const,
    catalog: {
      serverName: "orders",
      revision: 2,
      configRevision: "c".repeat(64),
      enabled: true,
      partial: false,
      observedAt: 1,
      tools: [],
      resources: [{ uri, name: "Orders", enabled }],
    },
  });
  const action = (status: string, extra: object = {}) => ({
    type: "action" as const,
    action: { id: "a1", digest: "d".repeat(64), status, ...extra },
  });
  function route(responses: (r: SongConnectionsRequest) => unknown, seen: string[] = []) {
    return createConnectionRoute({
      target: async () => target,
      execute: async (request) => {
        seen.push(request.action);
        return responses(request) as never;
      },
    });
  }

  test("reads an exact enabled resource through prepare and run", async () => {
    const seen: string[] = [];
    const read = route((r) => {
      if (r.action === "snapshot") return snapshot(1);
      if (r.action === "read_catalog") return catalog(URL_);
      if (r.action === "prepare_resource") return action("ready");
      return action("result", { result: { text: "Orders: 3", isError: false, truncated: false } });
    }, seen);
    expect(await read("bot-1", URL_, signal)).toEqual({
      kind: "text",
      page: { url: URL_, text: "Orders: 3" },
    });
    expect(seen).toEqual(["snapshot", "read_catalog", "prepare_resource", "run_action"]);
  });
  test("a read that needs the Owner's approval is neither run nor decided here", async () => {
    const seen: string[] = [];
    const read = route((r) => {
      if (r.action === "snapshot") return snapshot(1);
      if (r.action === "read_catalog") return catalog(URL_);
      return action("pending");
    }, seen);
    expect(await read("bot-1", URL_, signal)).toEqual({
      kind: "error",
      code: "TRACKING_CONNECTION_APPROVAL_REQUIRED",
      counts: false,
    });
    expect(seen).not.toContain("run_action");
    expect(seen).not.toContain("decide_action");
  });
  test("no covering connection means no access (a different address or a disabled resource)", async () => {
    for (const responses of [
      (r: SongConnectionsRequest) =>
        r.action === "snapshot" ? snapshot(1) : catalog("https://other.example.org/x"),
      (r: SongConnectionsRequest) => (r.action === "snapshot" ? snapshot(1) : catalog(URL_, false)),
      () => snapshot(0, false),
    ])
      expect(await route(responses)("bot-1", URL_, signal)).toEqual({ kind: "none" });
    const noTarget = createConnectionRoute({
      target: async () => null,
      execute: async () => ({}) as never,
    });
    expect(await noTarget("bot-1", URL_, signal)).toEqual({ kind: "none" });
  });
});

describe("the whole order with the real route builders", () => {
  test("public first, then connection, then browser, then Needs sign-in", async () => {
    const order: string[] = [];
    const ports = {
      readPublic: async () => {
        order.push("public");
        throw Object.assign(new Error("x"), { code: "SONG_RESEARCH_UNAVAILABLE" });
      },
      readConnection: async () => {
        order.push("connection");
        return { kind: "none" as const };
      },
      readBrowser: async () => {
        order.push("browser");
        return { kind: "needs_sign_in" as const };
      },
    };
    const read = await readTrackedPage(
      ports,
      { botId: "b", url: URL_, signedInRead: false },
      signal,
    );
    expect(order).toEqual(["public", "connection", "browser"]);
    expect(read).toEqual({ kind: "needs_sign_in", route: "browser" });
  });
});

describe("sign-in hand-off", () => {
  const initiator = { kind: "person" as const, sourceId: "t1" };
  test("takes the Bot's browser to the page, then raises the existing help request", async () => {
    const calls: string[] = [];
    const handoff = createSignInHandoff({
      resolve: async () => ({}),
      action: async (_r, a) => {
        calls.push(a.action);
        return {} as never;
      },
      requestHelp: async (botId, who, reason) => {
        calls.push(`help:${botId}:${who.kind}:${reason.length > 0}`);
      },
    });
    expect(await handoff("bot-1", URL_, initiator, "Sign in please")).toBe("requested");
    expect(calls).toEqual(["navigate", "help:bot-1:person:true"]);
  });
  test("a Bot with no browser has nothing to hand over", async () => {
    const help: string[] = [];
    const none = createSignInHandoff({
      resolve: async () => null,
      action: async () => ({}) as never,
      requestHelp: async () => void help.push("x"),
    });
    expect(await none("bot-1", URL_, initiator, "r")).toBe("unavailable");
    const denied = createSignInHandoff({
      resolve: async () => ({}),
      action: async () => {
        throw new Error("SONG_COMPUTER_DENIED");
      },
      requestHelp: async () => void help.push("x"),
    });
    expect(await denied("bot-1", URL_, initiator, "r")).toBe("unavailable");
    expect(help).toEqual([]);
  });
});
