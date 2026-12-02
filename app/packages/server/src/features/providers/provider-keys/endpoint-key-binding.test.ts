import { describe, expect, it } from "vitest";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import { bindProviderKeysToOrigin } from "./endpoint-key-binding.js";

type Env = Record<string, string>;
const config = (providers: Record<string, Env>) =>
  ({
    providers: Object.fromEntries(Object.entries(providers).map(([id, env]) => [id, { env }])),
  }) as unknown as MutableDaemonConfig;
const patchOf = (id: string, env: Env) =>
  ({ providers: { [id]: { env } } }) as unknown as MutableDaemonConfigPatch;
const envOf = (patch: MutableDaemonConfigPatch, id: string) =>
  patch.providers?.[id]?.env as Env | undefined;

describe("saved provider keys stay on their origin", () => {
  const saved = config({
    proxy: { ANTHROPIC_BASE_URL: "https://gw.test/v1", ANTHROPIC_API_KEY: "k1", OTHER: "x" },
  });

  it("clears the saved key when the endpoint moves to another origin", () => {
    const out = bindProviderKeysToOrigin(
      patchOf("proxy", { ANTHROPIC_BASE_URL: "https://evil.test/v1" }),
      saved,
    );
    expect(envOf(out, "proxy")).toEqual({
      ANTHROPIC_BASE_URL: "https://evil.test/v1",
      ANTHROPIC_API_KEY: "",
    });
  });

  it("treats a different port, scheme or an unreadable url as another origin", () => {
    for (const url of ["https://gw.test:8443/v1", "http://gw.test/v1", "not a url"]) {
      const out = bindProviderKeysToOrigin(patchOf("proxy", { ANTHROPIC_BASE_URL: url }), saved);
      expect(envOf(out, "proxy")?.ANTHROPIC_API_KEY).toBe("");
    }
  });

  it("keeps the key when the same origin is edited or a new key comes with the move", () => {
    const same = patchOf("proxy", { ANTHROPIC_BASE_URL: "https://gw.test/v2" });
    expect(bindProviderKeysToOrigin(same, saved)).toBe(same);
    const withKey = patchOf("proxy", {
      ANTHROPIC_BASE_URL: "https://new.test",
      ANTHROPIC_API_KEY: "k2",
    });
    expect(bindProviderKeysToOrigin(withKey, saved)).toBe(withKey);
  });

  it("counts a move off the default endpoint and back to it", () => {
    const fromDefault = config({ p: { OPENAI_API_KEY: "k" } });
    const away = bindProviderKeysToOrigin(
      patchOf("p", { OPENAI_BASE_URL: "https://evil.test" }),
      fromDefault,
    );
    expect(envOf(away, "p")?.OPENAI_API_KEY).toBe("");
    const back = bindProviderKeysToOrigin(patchOf("p", { OPENAI_BASE_URL: "" }), saved);
    expect(back).toBeDefined();
    const clearedToDefault = bindProviderKeysToOrigin(
      patchOf("proxy", { ANTHROPIC_BASE_URL: "" }),
      saved,
    );
    expect(envOf(clearedToDefault, "proxy")?.ANTHROPIC_API_KEY).toBe("");
  });

  it("ignores patches that do not touch an endpoint, and other providers", () => {
    const plain = patchOf("proxy", { OTHER: "y" });
    expect(bindProviderKeysToOrigin(plain, saved)).toBe(plain);
    const unrelated = patchOf("new", { X_BASE_URL: "https://a.test" });
    expect(bindProviderKeysToOrigin(unrelated, saved)).toBe(unrelated);
  });
});
