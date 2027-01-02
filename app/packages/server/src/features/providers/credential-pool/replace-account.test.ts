// Added by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ProviderPoolRequestSchema } from "@getpaseo/protocol/credential-pool";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";
import { CredentialPoolRuntime } from "./runtime.js";
import { CredentialPoolService } from "./service.js";

let dir: string;
beforeEach(() => {
  dir = createTempDirSync("pool-replace-", { cleanup: "manual" });
});
afterEach(() => removeTempDirSync(dir));

/** Three saved Claude logins the pool holds itself, then a new copy that may be signed in. */
function setup(options: { inUse?: boolean; named?: boolean } = {}) {
  const providers: Record<string, Record<string, unknown>> = {};
  const runtime = new CredentialPoolRuntime({
    home: path.join(dir, "pool"),
    paseoHome: dir,
    store: {
      get: () => ({ providers }) as unknown as MutableDaemonConfig,
      patch: (patch: MutableDaemonConfigPatch) => {
        for (const [id, value] of Object.entries(patch.providers ?? {}))
          providers[id] = { ...providers[id], ...(value as Record<string, unknown>) };
        for (const id of patch.removeProviders ?? []) delete providers[id];
        return { providers } as unknown as MutableDaemonConfig;
      },
    },
    logger: { warn: () => undefined, debug: () => undefined },
    env: {},
    homeDir: path.join(dir, "nohome"),
  });
  const saved = ["First", "Second", "Third"].map(
    (label) =>
      runtime.pool.addEntry({
        provider: "anthropic",
        label,
        authType: "oauth",
        source: "manual:oauth",
        accessToken: `${label}-token`,
      }).entry.id,
  );
  providers.fresh = { extends: "claude", label: "Second", instanceDir: true };
  const service = new CredentialPoolService({
    runtime,
    isAccountInUse: async () => options.inUse === true,
    ...(options.named ? { isAccountReferenced: async () => true } : {}),
  });
  const call = (input: Record<string, unknown>, client?: { clientShowsDeletion: boolean }) =>
    service.handle(
      ProviderPoolRequestSchema.parse({
        type: "provider.pool.request",
        requestId: "r",
        ...input,
      }),
      client,
    );
  const replace = () =>
    call({ operation: "replace", provider: "anthropic", id: saved[1], connectionId: "fresh" });
  const signIn = () => {
    const home = path.join(dir, "providers", "fresh");
    mkdirSync(home, { recursive: true });
    writeFileSync(path.join(home, ".credentials.json"), "{}");
  };
  const order = () =>
    runtime.pool.list("anthropic").map((entry) => entry.connectionId ?? entry.label);
  return { runtime, providers, call, replace, signIn, order };
}

describe("replacing a saved login with a provider copy", () => {
  it("changes nothing until the copy is signed in", async () => {
    const f = setup();

    const response = await f.replace();

    expect(response.payload.diagnostic).toContain("nothing was replaced");
    expect(f.order()).toEqual(["First", "Second", "Third"]);
  });

  it("puts the signed-in copy where the old login stood, also when asked twice", async () => {
    const f = setup();
    f.signIn();

    const response = await f.replace();
    await f.replace();

    expect(response.payload.diagnostic).toBeUndefined();
    expect(f.order()).toEqual(["First", "fresh", "Third"]);
  });

  it("keeps a login a conversation still uses, right below the copy", async () => {
    const f = setup({ inUse: true });
    f.signIn();

    const response = await f.replace();

    expect(response.payload.diagnostic).toContain("stays below");
    expect(f.order()).toEqual(["First", "fresh", "Second", "Third"]);
  });

  it("keeps a login a schedule or a Bot still names", async () => {
    const f = setup({ named: true });
    f.signIn();

    await f.replace();

    expect(f.order()).toEqual(["First", "fresh", "Second", "Third"]);
  });

  it("keeps a removed copy's folder for a client that does not say it is deleted", async () => {
    const f = setup();
    f.signIn();
    await f.replace();
    const entry = f.runtime.pool.list("anthropic").find((item) => item.connectionId === "fresh")!;

    await f.call({ operation: "remove", provider: "anthropic", id: entry.id });

    expect(f.providers.fresh).toBeUndefined();
    const folders = readdirSync(path.join(dir, "providers"));
    expect(folders).toEqual([expect.stringMatching(/^fresh\.removed-\d+$/)]);
  });

  it("leaves the folder to be deleted for a client that says so", async () => {
    const f = setup();
    f.signIn();
    await f.replace();
    const entry = f.runtime.pool.list("anthropic").find((item) => item.connectionId === "fresh")!;

    await f.call(
      { operation: "remove", provider: "anthropic", id: entry.id },
      { clientShowsDeletion: true },
    );

    expect(readdirSync(path.join(dir, "providers"))).toEqual(["fresh"]);
  });

  it("says which rows are copies whose sign-in folder goes with them", async () => {
    const f = setup();
    f.signIn();

    const response = await f.call({ operation: "list" });

    expect(response.payload.replacesAccounts).toBe(true);
    expect(f.runtime.connectionSummaries().get("fresh")).toMatchObject({
      providerCopy: true,
      ownsSignInFolder: true,
    });
  });
});
