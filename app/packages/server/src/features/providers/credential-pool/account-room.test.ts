import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountRoom, createAccountRoomReader, type RoomTarget } from "./account-room.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let dir: string;
beforeEach(() => {
  dir = createTempDirSync("pool-room-", { cleanup: "manual" });
});
afterEach(() => {
  vi.unstubAllEnvs();
  removeTempDirSync(dir);
});

function claudeHome(name: string): RoomTarget {
  const home = path.join(dir, name);
  mkdirSync(home, { recursive: true });
  writeFileSync(
    path.join(home, ".credentials.json"),
    JSON.stringify({ claudeAiOauth: { accessToken: `${name}-token` } }),
  );
  return { connectionId: name, provider: "anthropic", home };
}

function codexHome(name: string): RoomTarget {
  const home = path.join(dir, name);
  mkdirSync(home, { recursive: true });
  writeFileSync(
    path.join(home, "auth.json"),
    JSON.stringify({ tokens: { access_token: `${name}-token`, account_id: name } }),
  );
  return { connectionId: name, provider: "openai-codex", home };
}

/** Answers each account by the token it presents. Nothing here reaches a network. */
function usageApi(answers: Record<string, unknown>) {
  const asked: string[] = [];
  const fetch = (async (_url: unknown, init?: RequestInit) => {
    const token = new Headers(init?.headers).get("authorization")?.replace("Bearer ", "") ?? "";
    asked.push(token);
    const body = answers[token];
    if (body === undefined) return new Response("{}", { status: 500 });
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof globalThis.fetch;
  return { fetch, asked };
}

const claudeUsage = (session: number, weekly: number) => ({
  five_hour: { utilization: session },
  seven_day: { utilization: weekly },
  // A model-specific window does not decide which account a chat starts on.
  seven_day_opus: { utilization: 100 },
});

describe("reading how much room each account has", () => {
  it("takes the tighter of the session and weekly limits for Claude and Codex", async () => {
    const targets = [claudeHome("a"), claudeHome("b"), codexHome("c")];
    const api = usageApi({
      "a-token": claudeUsage(10, 70),
      "b-token": claudeUsage(100, 20),
      "c-token": {
        rate_limit: {
          primary_window: { used_percent: 40 },
          secondary_window: { used_percent: 5 },
        },
        code_review_rate_limit: { primary_window: { used_percent: 100 } },
      },
    });
    const room = new AccountRoom({ read: createAccountRoomReader({ fetch: api.fetch }) });
    await room.refresh(targets);
    expect([room.get("a"), room.get("b"), room.get("c")]).toEqual([30, 0, 60]);
    expect(api.asked.sort()).toEqual(["a-token", "b-token", "c-token"]);
  });

  it("reads only the account's own folder, never the computer's default sign-in", async () => {
    codexHome("default");
    vi.stubEnv("CODEX_HOME", path.join(dir, "default"));
    const empty = path.join(dir, "empty");
    mkdirSync(empty);
    const api = usageApi({ "default-token": { rate_limit: {} } });
    const keychain = vi.fn(() => null);
    const read = createAccountRoomReader({ fetch: api.fetch, readKeychain: keychain });
    expect(await read({ connectionId: "x", provider: "openai-codex", home: empty })).toBeNull();
    expect(await read({ connectionId: "y", provider: "anthropic", home: empty })).toBeNull();
    expect(api.asked).toEqual([]);
  });

  it("answers nothing when usage cannot be read", async () => {
    const targets = [claudeHome("refused"), claudeHome("shapeless")];
    const api = usageApi({ "shapeless-token": { unexpected: true } });
    const room = new AccountRoom({ read: createAccountRoomReader({ fetch: api.fetch }) });
    await room.refresh(targets);
    expect([room.get("refused"), room.get("shapeless")]).toEqual([undefined, undefined]);
  });

  it("asks each account at most once in five minutes and forgets old answers", async () => {
    let now = 0;
    const read = vi.fn(async (): Promise<number | null> => 50);
    const room = new AccountRoom({ read, now: () => now });
    const target = claudeHome("a");
    await room.refresh([target]);
    now = 4 * 60_000;
    await room.refresh([target]);
    expect(read).toHaveBeenCalledTimes(1);
    now = 5 * 60_000 + 1;
    expect(room.get("a")).toBeUndefined();
    read.mockRejectedValueOnce(new Error("offline"));
    await room.refresh([target]);
    expect(read).toHaveBeenCalledTimes(2);
    expect(room.get("a")).toBeUndefined();
  });

  it("does not make a new chat wait for a slow account", async () => {
    let answer!: (value: number) => void;
    const read = vi.fn(
      () =>
        new Promise<number | null>((resolve) => {
          answer = resolve;
        }),
    );
    const room = new AccountRoom({ read, waitMs: 20 });
    const target = claudeHome("a");
    await room.refresh([target]);
    expect(room.get("a")).toBeUndefined();
    await Promise.race([room.refresh([target]), new Promise((done) => setTimeout(done, 100))]);
    // The request already in flight is shared, and its answer serves the next chat.
    expect(read).toHaveBeenCalledTimes(1);
    answer(80);
    await new Promise((done) => setTimeout(done, 0));
    expect(room.get("a")).toBe(80);
  });
});
