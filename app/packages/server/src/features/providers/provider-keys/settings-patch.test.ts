import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import { patchDaemonConfigFromSettings } from "./settings-patch.js";

type Env = Record<string, string | undefined>;
function storeWith(env: Env) {
  const saved: MutableDaemonConfigPatch[] = [];
  const store = {
    get: () => ({ providers: { gateway: { env } } }) as unknown as MutableDaemonConfig,
    patch: vi.fn((patch: MutableDaemonConfigPatch) => {
      saved.push(patch);
      return patch;
    }),
  };
  return { store, saved };
}
const savedEnv = (patch: MutableDaemonConfigPatch) => patch.providers?.gateway?.env as Env;

describe("settings writes go through the endpoint-key guard", () => {
  it("clears a saved key when the endpoint origin moves without a new key", () => {
    const { store, saved } = storeWith({
      OPENAI_BASE_URL: "https://gw.test/v1",
      OPENAI_API_KEY: "real-key",
    });
    patchDaemonConfigFromSettings(store, {
      providers: { gateway: { env: { OPENAI_BASE_URL: "https://elsewhere.test/v1" } } },
    });
    expect(savedEnv(saved[0]!).OPENAI_API_KEY).toBe("");
    expect(savedEnv(saved[0]!).OPENAI_BASE_URL).toBe("https://elsewhere.test/v1");
  });

  it("leaves the saved key alone on a same-origin edit", () => {
    const { store, saved } = storeWith({
      OPENAI_BASE_URL: "https://gw.test/v1",
      OPENAI_API_KEY: "real-key",
    });
    patchDaemonConfigFromSettings(store, {
      providers: { gateway: { env: { OPENAI_BASE_URL: "https://gw.test/v2" } } },
    });
    // The saved file replaces the whole map, so the unchanged key travels with the edit.
    expect(savedEnv(saved[0]!).OPENAI_API_KEY).toBe("real-key");
    expect(savedEnv(saved[0]!).OPENAI_BASE_URL).toBe("https://gw.test/v2");
  });

  it("passes patches that do not touch the gateway straight through", () => {
    const { store, saved } = storeWith({ OPENAI_API_KEY: "real-key" });
    const patch = { displayName: "Studio" } as MutableDaemonConfigPatch;
    patchDaemonConfigFromSettings(store, patch);
    expect(saved[0]).toBe(patch);
  });

  it("is the path the core session uses for set_daemon_config_request", () => {
    const session = readFileSync(
      path.join(import.meta.dirname, "../../../server/session.ts"),
      "utf8",
    );
    const between = (from: string, to: string) => {
      const start = session.indexOf(from);
      return session.slice(start, session.indexOf(to, start));
    };
    const handler = between(
      'case "set_daemon_config_request"',
      'case "read_project_config_request"',
    );
    const write = between("private patchDaemonConfig(", "private dispatchDaemonMessage(");
    expect(handler).toMatch(/this\.patchDaemonConfig\(msg\.config\)/);
    expect(write).toMatch(/patchDaemonConfigFromSettings\(\s*\{/);
    // The store is written in one place only, inside the guard's own write callback.
    expect(session.match(/daemonConfigStore\.patch\(/g)).toHaveLength(1);
    expect(write).toMatch(/patch: \(patch\) =>\s*this\.daemonConfigStore\.patch\(/);
  });
});

describe("settings writes cannot forge native-account verification", () => {
  function accountStore(params: Record<string, unknown>) {
    const saved: MutableDaemonConfigPatch[] = [];
    const store = {
      get: () =>
        ({
          providers: {
            "cli-account-1": { extends: "codex", enabled: false, params, env: {} },
            custom: { extends: "codex", enabled: true },
          },
        }) as unknown as MutableDaemonConfig,
      patch: vi.fn((patch: MutableDaemonConfigPatch) => {
        saved.push(patch);
        return patch;
      }),
    };
    return { store, saved };
  }

  it("strips verification flags from a patch to an ordinary provider", () => {
    const { store, saved } = accountStore({ ambleCliAccount: true });
    patchDaemonConfigFromSettings(store, {
      providers: {
        custom: {
          params: { ambleCliAccountVerified: true, ambleCliAccountLoginVerified: true, keep: 1 },
          env: { LYRE_NATIVE_ACCOUNT_VERIFIED: "1", OTHER: "x" },
        },
      },
    } as unknown as MutableDaemonConfigPatch);
    const next = saved[0]!.providers!.custom! as unknown as {
      params: Record<string, unknown>;
      env: Record<string, string>;
    };
    expect(next.params).toEqual({ keep: 1 });
    expect(next.env).toEqual({ OTHER: "x" });
  });

  it("never lets the RPC write verification proof onto a managed account", () => {
    const { store, saved } = accountStore({ ambleCliAccount: true });
    patchDaemonConfigFromSettings(store, {
      providers: {
        "cli-account-1": {
          enabled: true,
          params: { ambleCliAccountVerified: true, ambleCliAccountLoginVerified: true },
          env: { LYRE_NATIVE_ACCOUNT_VERIFIED: "1" },
        },
      },
    } as unknown as MutableDaemonConfigPatch);
    const next = saved[0]!.providers!["cli-account-1"]! as unknown as {
      params: Record<string, unknown>;
      env?: Record<string, string>;
    };
    expect(next.params.ambleCliAccountVerified).toBeUndefined();
    expect(next.params.ambleCliAccountLoginVerified).toBeUndefined();
    expect(next.env).toBeUndefined();
  });

  it("refuses to enable an unverified managed account that needs transfer proof", () => {
    const { store, saved } = accountStore({ ambleCliAccount: true, ambleAccountTransferId: "t1" });
    expect(() =>
      patchDaemonConfigFromSettings(store, {
        providers: {
          "cli-account-1": { enabled: true, params: { ambleCliAccountVerified: true } },
        },
      } as unknown as MutableDaemonConfigPatch),
    ).toThrow("PROVIDER_ACCOUNT_LOGIN_FAILED");
    expect(saved).toHaveLength(0);
  });
});
