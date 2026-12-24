import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import type { PluginServerContext } from "@amble/plugin/server";
import type { MutableDaemonConfig } from "@amble/protocol/messages";
import contribute from "../../../../../../plugins/opencode-go-usage-source/index.server.js";
import { getOpenCodeUsageReference } from "../../../integrations/opencode/usage.js";
import {
  UsageSourceRegistry,
  type UsageSource,
} from "../../../server/plugins/usage-sources/index.js";
import { listSavedConnectionUsage } from "./usage.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

afterEach(() => vi.unstubAllGlobals());

/** The built-in source as it registers itself, without reading this computer's OpenCode logins. */
function registry() {
  const sources = new UsageSourceRegistry();
  contribute({
    // Inputs are validated against the declared schema, as the plugin host does.
    registerUsageSource: (source: UsageSource & { input: { parse(input: unknown): unknown } }) =>
      sources.register({
        ...source,
        discover: async () => [],
        ...(source.identify
          ? { identify: async (input) => source.identify!(source.input.parse(input)) }
          : {}),
        fetch: async (input) => source.fetch(source.input.parse(input)),
      }),
  } as unknown as PluginServerContext);
  return sources;
}

function runtime(sources: UsageSourceRegistry) {
  return {
    resolveUsageReference: (reference: Parameters<UsageSourceRegistry["resolveReference"]>[0]) =>
      sources.resolveReference(reference),
    listUsageReports: (options: { reportIds: string[]; forceRefresh?: boolean }) =>
      sources.listReports(options),
  };
}

function sessionRegistry(env: Record<string, string>) {
  const sources = new UsageSourceRegistry(
    Date.now,
    300_000,
    { warn: () => {} },
    {
      hasAgent: (id) => id === "session-agent",
      usageSession: (id) =>
        id === "session-agent"
          ? {
              provider: "opencode",
              model: "opencode-go/deepseek-v4.1-flash",
              env,
              sessionKey: "session-key",
            }
          : null,
    },
  );
  contribute({
    registerUsageSource: (source: UsageSource & { input: { parse(input: unknown): unknown } }) =>
      sources.register({
        ...source,
        discover: (scope) => (scope.kind === "session" ? source.discover!(scope) : []),
        ...(source.identify
          ? { identify: async (input) => source.identify!(source.input.parse(input)) }
          : {}),
        fetch: async (input) => source.fetch(source.input.parse(input)),
      }),
  } as unknown as PluginServerContext);
  return sources;
}

function goKey(label: string, key: string) {
  return {
    extends: "opencode",
    label,
    enabled: true,
    params: { ambleDirectKey: true, ambleDirectKeyProvider: "opencode-go" },
    env: { OPENCODE_API_KEY: key },
  };
}

function savedKeys(keys: Record<string, string>) {
  const providers = Object.fromEntries(
    Object.entries(keys).map(([label, key]) => [`direct-key-${label}`, goKey(label, key)]),
  );
  return { providers } as unknown as MutableDaemonConfig;
}

/** The response shape of https://opencode.ai/zen/go/v1/usage; each known key has its own meters. */
function stubGoApi(percentByKey: Record<string, number>) {
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const key = new Headers(init.headers).get("Authorization")?.replace("Bearer ", "") ?? "";
    const percent = percentByKey[key];
    if (String(url).includes("/console/") || percent === undefined)
      return new Response(null, { status: 401 });
    const window = { status: "ok", percent, resetsAt: "2026-12-31T00:00:00.000Z" };
    return Response.json({ usage: { rolling: window, weekly: window, monthly: window } });
  });
}

test("two saved OpenCode Go keys each report their own usage", async () => {
  stubGoApi({ "go-key-one": 12, "go-key-two": 67 });
  const reports = await listSavedConnectionUsage({
    config: savedKeys({ Skylight: "go-key-one", Jonathan: "go-key-two" }),
    ambleHome: "/private/amble",
    runtime: runtime(registry()),
  });

  expect(
    reports.map(({ account, report }) => ({
      name: account.label,
      used: report.status === "available" ? report.windows[0]?.usedPct : report.status,
    })),
  ).toEqual([
    { name: "Skylight", used: 12 },
    { name: "Jonathan", used: 67 },
  ]);
  expect(new Set(reports.map((report) => report.id)).size).toBe(2);
  expect(JSON.stringify(reports)).not.toMatch(/go-key-/);
});

test("a key OpenCode refuses says so instead of showing another account's usage", async () => {
  stubGoApi({});
  const [report] = await listSavedConnectionUsage({
    config: savedKeys({ Revoked: "go-key-revoked" }),
    ambleHome: "/private/amble",
    runtime: runtime(registry()),
  });
  expect(report?.report).toEqual({
    status: "unavailable",
    problem: { kind: "rejected", status: 401 },
  });
});

test("keeps the unmatched-key message when no usage source can take the key", async () => {
  const [report] = await listSavedConnectionUsage({
    config: savedKeys({ Skylight: "go-key-one" }),
    ambleHome: "/private/amble",
    runtime: runtime(new UsageSourceRegistry()),
  });
  expect(report?.report).toMatchObject({
    status: "unavailable",
    problem: { detail: expect.stringContaining("could not match this key") },
  });
});

test("an agent chat on a saved key lists that key's usage for its context menu", async () => {
  stubGoApi({ "go-key-one": 12, "go-key-two": 67 });
  const sources = sessionRegistry({
    OPENCODE_API_KEY: "go-key-one",
    AMBLE_DIRECT_OPENCODE_PROVIDER: "opencode-go",
    AMBLE_DIRECT_OPENCODE_KEY_ENV: "OPENCODE_API_KEY",
  });
  const reports = await sources.listReports({ agentId: "session-agent" });
  expect(reports).toHaveLength(1);
  expect(reports[0]).toMatchObject({
    sourceId: "opencode-go",
    report: { status: "available", windows: [{ usedPct: 12 }, { usedPct: 12 }, { usedPct: 12 }] },
  });

  const saved = await listSavedConnectionUsage({
    config: savedKeys({ Skylight: "go-key-one", Jonathan: "go-key-two" }),
    ambleHome: "/private/amble",
    runtime: runtime(sources),
    reportIds: reports.map((entry) => entry.id),
    existingReports: reports,
  });
  expect(saved.map((entry) => entry.account.label)).toEqual(["Skylight"]);
});

test("a chat on a saved key reports that key, never the CLI login", async () => {
  const dataHome = await createTempDir("opencode-go-reference-", { cleanup: "manual" });
  try {
    await mkdir(join(dataHome, "opencode"));
    await writeFile(
      join(dataHome, "opencode", "auth.json"),
      JSON.stringify({ "opencode-go": { type: "api", key: "cli-login-key" } }),
    );
    const env = {
      XDG_DATA_HOME: dataHome,
      OPENCODE_API_KEY: "saved-key",
      AMBLE_DIRECT_OPENCODE_PROVIDER: "opencode-go",
      AMBLE_DIRECT_OPENCODE_KEY_ENV: "OPENCODE_API_KEY",
    };
    await expect(getOpenCodeUsageReference("opencode-go/model", env)).resolves.toEqual({
      source: "opencode-go",
      input: { apiKey: "saved-key" },
    });
    await expect(
      getOpenCodeUsageReference("opencode-go/model", { ...env, OPENCODE_API_KEY: "" }),
    ).resolves.toBeNull();
    await expect(
      getOpenCodeUsageReference("opencode-go/model", { XDG_DATA_HOME: dataHome }),
    ).resolves.toEqual({ source: "opencode-go", input: { apiKey: "cli-login-key" } });
  } finally {
    await removeTempDir(dataHome);
  }
});
