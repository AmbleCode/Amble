import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";
import {
  copySignedIn,
  configuredSubscriptionCopy,
  refreshCopySignIn,
} from "../provider-copies/index.js";
import { CredentialPoolRuntime } from "./runtime.js";

let dir: string;
beforeEach(() => {
  dir = createTempDirSync("pool-copies-", { cleanup: "manual" });
});
afterEach(() => removeTempDirSync(dir));

const copyHome = (id: string) => path.join(dir, "providers", id);

function signIn(id: string, file: string, body = "{}"): void {
  mkdirSync(copyHome(id), { recursive: true });
  writeFileSync(path.join(copyHome(id), file), body);
}

function setup(configured: Record<string, Record<string, unknown>>) {
  const providers = { ...configured };
  const asked: string[] = [];
  const runtime = new CredentialPoolRuntime({
    home: path.join(dir, "pool"),
    paseoHome: dir,
    store: {
      get: () => ({ providers }) as unknown as MutableDaemonConfig,
      patch: (patch: MutableDaemonConfigPatch) => {
        for (const id of patch.removeProviders ?? []) delete providers[id];
        return { providers } as unknown as MutableDaemonConfig;
      },
    },
    logger: { warn: () => undefined, debug: () => undefined },
    usageFetch: (async (_url: unknown, init?: RequestInit) => {
      const token = new Headers(init?.headers).get("authorization")?.replace("Bearer ", "") ?? "";
      asked.push(token);
      const used = token === "work-token" ? 90 : 10;
      return new Response(JSON.stringify({ five_hour: { utilization: used } }), { status: 200 });
    }) as typeof globalThis.fetch,
    env: {},
    homeDir: path.join(dir, "nohome"),
  });
  const listed = () => runtime.pool.list("anthropic").map((entry) => entry.connectionId);
  return { runtime, providers, listed, asked };
}

const claudeCopy = (label: string) => ({ extends: "claude", label, instanceDir: true });
const login = (token: string) =>
  JSON.stringify({ claudeAiOauth: { accessToken: token, expiresAt: Date.now() + 3_600_000 } });

describe("provider copies in the credential pool", () => {
  it("lists a copy once it is signed in, without holding its tokens", async () => {
    const f = setup({ work: claudeCopy("Work") });
    await f.runtime.refreshCopies();
    f.runtime.mirrorNow();
    expect(f.listed()).toEqual([]);

    signIn("work", ".credentials.json", login("work-token"));
    await f.runtime.refreshCopies();
    f.runtime.mirrorNow();
    const [entry] = f.runtime.pool.list("anthropic");
    expect(entry).toMatchObject({ connectionId: "work", label: "Work", authType: "oauth" });
    expect(entry.accessToken).toBeUndefined();
    expect(f.runtime.connectionSummaries().get("work")).toMatchObject({
      kind: "account",
      provider: "claude",
    });
  });

  it("keeps a signed-out copy's place and drops a removed one", async () => {
    const f = setup({ work: claudeCopy("Work"), home: claudeCopy("Home") });
    signIn("work", ".credentials.json", login("work-token"));
    signIn("home", ".claude.json", JSON.stringify({ oauthAccount: {} }));
    await f.runtime.refreshCopies();
    f.runtime.mirrorNow();
    expect(f.listed()).toEqual(["work", "home"]);

    rmSync(path.join(copyHome("work"), ".credentials.json"));
    await f.runtime.refreshCopies();
    f.runtime.mirrorNow();
    expect(f.listed()).toEqual(["work", "home"]);
    expect(f.runtime.startOrder()).toEqual(["home", "work"]);

    delete f.providers.work;
    await f.runtime.refreshCopies();
    f.runtime.mirrorNow();
    expect(f.listed()).toEqual(["home"]);
  });

  it("benches, ranks and reads room like any other sign-in", async () => {
    const f = setup({ work: claudeCopy("Work"), home: claudeCopy("Home") });
    signIn("work", ".credentials.json", login("work-token"));
    signIn("home", ".credentials.json", login("home-token"));
    await f.runtime.refreshCopies();
    f.runtime.mirrorNow();

    await f.runtime.refreshRoom();
    expect(f.asked.sort()).toEqual(["home-token", "work-token"]);
    expect(f.runtime.startOrder()).toEqual(["home", "work"]);

    expect(f.runtime.recordBench("work", { status: "dead" } as never)).toBe(true);
    expect(f.runtime.health("work")).toBe("dead");
    expect(f.runtime.rank(["home", "work"], "home")).toEqual(["work", "home"]);
  });

  it("counts only subscription copies with a folder of their own", async () => {
    const copy = (config: Record<string, unknown>) =>
      configuredSubscriptionCopy(dir, "work", config);
    expect(copy({ extends: "claude" })).toBeUndefined();
    expect(copy({ extends: "gemini", instanceDir: true })).toBeUndefined();
    expect(
      copy({ extends: "codex", instanceDir: true, instanceSettings: { authMode: "api_key" } }),
    ).toBeUndefined();
    const codex = copy({ extends: "codex", instanceDir: true });
    expect(codex).toEqual({ provider: "codex", home: copyHome("work") });
    await refreshCopySignIn(codex!);
    expect(copySignedIn(codex!)).toBe(false);
  });
});
