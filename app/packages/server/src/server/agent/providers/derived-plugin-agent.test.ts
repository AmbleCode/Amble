import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import type { ProviderDerivationState } from "@getpaseo/plugin/server/provider";
import type { AgentClient } from "../agent-sdk-types.js";
import { DerivedAgentClient } from "./derived-plugin-agent.js";

const logger = pino({ level: "silent" });
const modes = [
  { id: "default", label: "Default", description: "", icon: "ShieldCheck", colorTier: "safe" },
];

function fakeInner(env: Record<string, string>) {
  const inner = {
    provider: "codex",
    capabilities: { supportsStreaming: true },
    env,
    createSession: vi.fn(async (config: { provider: string }) => ({
      provider: config.provider,
      close: async () => undefined,
    })),
    resumeSession: vi.fn(async () => ({ provider: "codex", close: async () => undefined })),
    fetchCatalog: vi.fn(),
    isAvailable: vi.fn(async () => true),
    getDiagnostic: vi.fn(async () => ({ diagnostic: "inner ok" })),
    shutdown: vi.fn(async () => undefined),
  };
  return inner as unknown as AgentClient & typeof inner;
}

function setup(states: ProviderDerivationState[]) {
  const inners: Array<ReturnType<typeof fakeInner>> = [];
  let call = 0;
  const resolve = vi.fn(async () => states[Math.min(call++, states.length - 1)]!);
  const client = new DerivedAgentClient({
    provider: "gateway",
    label: "Gateway",
    derive: { from: "codex", resolve },
    modes,
    defaultModeId: "default",
    logger,
    createInner: (env) => {
      const inner = fakeInner(env);
      inners.push(inner);
      return inner;
    },
  });
  return { client, inners, resolve };
}

const ready = (
  key: string,
  extra: Partial<ProviderDerivationState> = {},
): ProviderDerivationState =>
  ({
    status: "ready",
    env: { OPENAI_BASE_URL: `http://127.0.0.1:1/${key}`, OPENAI_API_KEY: key },
    models: [
      { id: "auto", label: "auto", isDefault: true },
      { id: "hidden", label: "hidden", isSelectable: false, contextWindowMaxTokens: 1000 },
    ],
    ...extra,
  }) as ProviderDerivationState;

describe("DerivedAgentClient", () => {
  it("launches on an adapter built for the environment resolved at that moment", async () => {
    const { client, inners } = setup([ready("one"), ready("one"), ready("two")]);
    const first = await client.createSession({ provider: "gateway", cwd: "/p" });
    await client.createSession({ provider: "gateway", cwd: "/p" });
    await client.createSession({ provider: "gateway", cwd: "/p" });
    // One static instance for capabilities plus one per distinct environment.
    expect(inners.map((inner) => inner.env.OPENAI_API_KEY)).toEqual([undefined, "one", "two"]);
    expect(inners[1]!.createSession).toHaveBeenCalledTimes(2);
    expect(first.provider).toBe("gateway");
  });

  it("offers the plugin's models with the adapter's modes", async () => {
    const { client } = setup([ready("one")]);
    const catalog = await client.fetchCatalog({ scope: "global" });
    expect(catalog.defaultModeId).toBe("default");
    expect(catalog.modes.map((mode) => mode.id)).toEqual(["default"]);
    expect(catalog.models).toEqual([
      { provider: "gateway", id: "auto", label: "auto", isDefault: true },
      {
        provider: "gateway",
        id: "hidden",
        label: "hidden",
        isSelectable: false,
        contextWindowMaxTokens: 1000,
      },
    ]);
  });

  it("fails closed with the plugin's reason and reports a missing runtime as not installed", async () => {
    const { client } = setup([
      { status: "unavailable", reason: "Install the runtime first.", installed: false },
      ready("one"),
    ]);
    await expect(client.createSession({ provider: "gateway", cwd: "/p" })).rejects.toThrow(
      "Install the runtime first.",
    );
    expect(client.isInstalled()).toBe(false);
    expect(await client.isAvailable()).toBe(true);
    expect(client.isInstalled()).toBe(true);
  });

  it("is unavailable, not throwing, when the plugin cannot answer", async () => {
    const { client, resolve } = setup([ready("one")]);
    resolve.mockRejectedValue(new Error("plugin stopped"));
    expect(await client.isAvailable()).toBe(false);
    expect((await client.getDiagnostic()).diagnostic).toContain("plugin stopped");
  });

  it("keys the catalogue by the plugin's key and falls back to a hash of the environment", async () => {
    const { client } = setup([
      ready("one", { cacheKey: "sel-1" }),
      ready("secret-two"),
      ready("secret-two"),
      ready("three"),
    ]);
    expect(await client.getCatalogCacheKey()).toBe("gateway:sel-1");
    const second = await client.getCatalogCacheKey();
    // The environment holds the gateway credential, so it never appears in the key itself.
    expect(second).not.toContain("secret-two");
    expect(second).toMatch(/^gateway:[0-9a-f]{32}$/u);
    expect(await client.getCatalogCacheKey()).toBe(second);
    expect(await client.getCatalogCacheKey()).not.toBe(second);
  });

  it("shuts down every adapter it created and refuses later use", async () => {
    const { client, inners } = setup([ready("one")]);
    await client.createSession({ provider: "gateway", cwd: "/p" });
    await client.shutdown();
    expect(inners.every((inner) => inner.shutdown.mock.calls.length === 1)).toBe(true);
    await expect(client.createSession({ provider: "gateway", cwd: "/p" })).rejects.toThrow(
      "closed",
    );
  });
});
