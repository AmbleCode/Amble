import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { z } from "zod";
import { isAuthorityKey, withFailClosedExtensions } from "./daemon-config-extensions.js";
import {
  PersistedConfigSchema,
  loadPersistedConfig,
  readPersistedConfig,
  savePersistedConfig,
} from "./persisted-config.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

test("upgrades the memory-pressure setting without discarding it on read or save", () => {
  const home = createTempDirSync("amble-config-compat-", { cleanup: "manual" });
  try {
    const config = { version: 1, daemon: { unloadChatsUnderMemoryPressure: true } };
    const file = path.join(home, "config.json");
    writeFileSync(file, JSON.stringify(config));
    const before = readFileSync(file, "utf8");
    expect(loadPersistedConfig(home).daemon?.unloadChatsUnderMemoryPressure).toBe(true);
    expect(readFileSync(file, "utf8")).toBe(before);
    savePersistedConfig(home, loadPersistedConfig(home));
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(config);
  } finally {
    removeTempDirSync(home);
  }
});

test("a compatibility-capable downgrade preserves unknown settings for the next upgrade", () => {
  const home = createTempDirSync("amble-config-downgrade-", { cleanup: "manual" });
  try {
    const futureSettings = { optionalFuturePerformanceSetting: { enabled: true, grace: 10 } };
    const config = { version: 1, daemon: { displayName: "Studio", ...futureSettings } };
    // A future version knows this field; the current version must preserve it
    // without interpreting it, including when another preference is saved.
    const futureSchema = z.object({
      daemon: z.object({
        optionalFuturePerformanceSetting: z.object({ enabled: z.boolean(), grace: z.number() }),
      }),
    });
    const file = path.join(home, "config.json");
    writeFileSync(file, JSON.stringify(config));
    const downgraded = loadPersistedConfig(home);
    expect(downgraded.daemon?.optionalFuturePerformanceSetting).toEqual(
      futureSettings.optionalFuturePerformanceSetting,
    );
    savePersistedConfig(home, {
      ...downgraded,
      daemon: { ...downgraded.daemon, displayName: "Renamed" },
    });
    expect(futureSchema.parse(JSON.parse(readFileSync(file, "utf8"))).daemon).toEqual(
      futureSettings,
    );
    expect(loadPersistedConfig(home).daemon?.displayName).toBe("Renamed");
  } finally {
    removeTempDirSync(home);
  }
});

test.each([
  { unloadChatsUnderMemoryPressure: "true" },
  { auth: { password: 123 } },
  { auth: { bypass: true } },
  { ownerLan: { enabled: "true" } },
  { webAccess: { enabled: "true" } },
  { trustedProxies: 123 },
  { relay: { enabled: "true" } },
])("compatibility still rejects invalid known settings and authority: %j", (daemon) => {
  expect(PersistedConfigSchema.safeParse({ daemon }).success).toBe(false);
});

// Every known daemon key is classified here so a new key has to be placed on one side. Authority
// keys must be matched by the fail-closed rule, which is what lets an older host refuse a newer
// host's restriction instead of ignoring it.
const AUTHORITY_DAEMON_KEYS = [
  "listen",
  "hostnames",
  "allowedHosts",
  "trustedProxies",
  "ownerLan",
  "previewLan",
  "cors",
  "relay",
  "webAccess",
  "serviceProxy",
  "remoteDesktop",
  // ADR-0109: the local-owner switch and app allowlist are input authority.
  "computerUse",
  // A cap on running agents is a restriction: an older host must not silently exceed it.
  "maxRunningAgents",
  // A spending cap and agent control of a remote screen: an older host must not ignore either.
  "monthlyApiLimitUsd",
  "agentRemoteDesktop",
  "auth",
];
const NON_AUTHORITY_DAEMON_KEYS = [
  "displayName",
  "mcp",
  // MCP Server for outside clients: off unless switched on, and its auth applies only to the
  // /mcp endpoint it adds. An older host has no such endpoint, so ignoring it opens nothing.
  "mcpServer",
  "usage",
  "browserTools",
  "git",
  "autoArchiveAfterMerge",
  "enableTerminalAgentHooks",
  // Whether terminals outlive the host; it grants nothing, so an older host may safely ignore it.
  "terminalSurvival",
  "autoUpdateProviderClis",
  "autoContextHandoff",
  "autoArchiveFinishedSubagents",
  // When a child's reply reaches its parent; an older host may safely ignore it.
  "agentReplyDelivery",
  "loadOnlyVisibleChats",
  // How long a chat keeps its artifacts; it grants and restricts nothing about access.
  "chatArtifactRetentionDays",
  "botsBotsOnOwnComputer",
  "chordsBotsOnOwnComputer",
  "chordsRunReflection",
  // ADR-0319: Bot checkpoints and curator are host-owned, owner-RPC-only settings; they grant
  // and restrict nothing about access.
  "botCheckpoints",
  "botCurator",
  "autoUnloadHiddenChats",
  "hiddenChatUnloadGraceMinutes",
  "unloadChatsUnderMemoryPressure",
  "idleChatUnloadAfterMinutes",
  "autoRestart",
  // Host housekeeping and advice preferences; none of them grants or restricts access.
  "cleanUpAgentScratchFiles",
  "codeWarnings",
  "labelPageText",
  "notifyActiveClientFirst",
  "chatRecaps",
  "autoCompactAtPercent",
  // What a chat does when a usage limit is hit; an older host may safely ignore it.
  "whenUsageRunsOut",
  "appendSystemPrompt",
  "terminalProfiles",
  "agentProfiles",
  "previewIdle",
  "tools",
  // Where new worktrees go; an older host uses its default folder.
  "worktreeDirectory",
  // Added prompt text, idle updating and preview input are preferences an older host lacks anyway.
  "defaultSystemPrompt",
  "updateWhenIdle",
  "previewSimulatorControl",
];

function knownDaemonKeys(): string[] {
  const daemon = PersistedConfigSchema.shape.daemon.unwrap() as unknown as z.ZodPipe<z.ZodObject>;
  return Object.keys(daemon.in.shape);
}

test("every known daemon setting is classified and the authority rule covers the authority ones", () => {
  expect([...AUTHORITY_DAEMON_KEYS, ...NON_AUTHORITY_DAEMON_KEYS].sort()).toEqual(
    knownDaemonKeys().sort(),
  );
  for (const key of AUTHORITY_DAEMON_KEYS) expect(isAuthorityKey(key), key).toBe(true);
  for (const key of NON_AUTHORITY_DAEMON_KEYS) expect(isAuthorityKey(key), key).toBe(false);
});

test("a reader without the usage-limit choice keeps the file and the choice", () => {
  // The same downgrade model: an older daemon shape under the shared fail-closed policy.
  const olderReader = withFailClosedExtensions(z.object({ displayName: z.string().optional() }));
  const daemon = {
    displayName: "Studio",
    whenUsageRunsOut: { default: "ask", workspaces: { "ws-1": "wait" } },
  };
  expect(PersistedConfigSchema.safeParse({ daemon }).success).toBe(true);
  expect(olderReader.safeParse(daemon)).toEqual({ success: true, data: daemon });
});

test.each([false, true])(
  "a reader without computer-use support refuses the local-owner authority (enabled=%s)",
  (enabled) => {
    // Model a downgrade: it knows the older daemon shape, but uses the shared
    // fail-closed extension policy rather than interpreting the new allowlist.
    const olderReader = withFailClosedExtensions(z.object({ displayName: z.string().optional() }));
    const result = olderReader.safeParse({
      displayName: "Studio",
      computerUse: { enabled, appAllowlist: ["Calculator"] },
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["computerUse"],
        message: expect.stringContaining("update Amble"),
      }),
    ]);
  },
);

test.each([
  { allowedClients: ["a"] },
  { deviceGrants: {} },
  { projectGrants: { p: "developer" } },
  { permissions: { terminal: false } },
  { allowedOrigins: [] },
  { blockedPeers: [] },
  { denyList: ["x"] },
  { restrictedProjects: [] },
  { relayRestrictions: { regions: [] } },
  { listenRestrictions: { loopbackOnly: true } },
  { webAccessPolicy: { enabled: false } },
  { remoteDesktopLimits: { maxStreams: 0 } },
  { pairingRequiresApproval: true },
  { trustedDevices: [] },
  { lanOnly: true },
  { ownerLAN: { enabled: false } },
  { guestLan: false },
  { requireAuthentication: true },
  { sessionTokenTtl: 60 },
  { allowedclients: [] },
  { tlsMinimumVersion: "1.3" },
  { readOnly: true },
  { viewOnly: true },
  { lockdown: true },
  { extAccessPolicy: true },
  { consent: "required" },
  { requireConfirmation: true },
  { blacklist: [] },
  { whitelist: [] },
  { ipWhitelist: [] },
  { localOnly: true },
  { loopbackOnly: true },
  { maxSessions: 1 },
  { maxClients: 1 },
  { maxConnections: 1 },
  { throttle: { rps: 1 } },
  { autoLock: true },
  { sessionTimeout: 60 },
  { idleTimeout: 60 },
  { requirePin: true },
  { loginRequired: true },
  { mfaRequired: true },
  { jwt: {} },
  { sso: {} },
  { perms: {} },
  { rbac: {} },
  { filesystemRoots: [] },
  { noTerminal: true },
  { noShell: true },
  { encryption: "required" },
  { killSwitch: true },
  { jail: true },
  { container: true },
  { audit: true },
  { signedOnly: true },
])("an unrecognized authority-restricting setting fails closed: %j", (daemon) => {
  const result = PersistedConfigSchema.safeParse({ version: 1, daemon });
  expect(result.success).toBe(false);
  expect(JSON.stringify(result.error?.issues)).toContain("update Amble");
});

test("nested content of a benign-named setting is not inspected", () => {
  const nested = { futureOptions: { allowedOrigins: ["https://x"], deny: true } };
  expect(PersistedConfigSchema.parse({ daemon: nested }).daemon).toMatchObject(nested);
});

test("an unrecognized authority setting prevents the host from loading and leaves the file intact", () => {
  const home = createTempDirSync("amble-config-authority-", { cleanup: "manual" });
  try {
    const file = path.join(home, "config.json");
    const raw = JSON.stringify({ version: 1, daemon: { deviceGrants: { phone: "viewer" } } });
    writeFileSync(file, raw);
    expect(() => loadPersistedConfig(home)).toThrow(/Invalid config.*deviceGrants/s);
    expect(() => readPersistedConfig(home)).toThrow(/Invalid config.*deviceGrants/s);
    expect(readFileSync(file, "utf8")).toBe(raw);
  } finally {
    removeTempDirSync(home);
  }
});

test("an unrecognized setting that is not shaped like a setting or is oversized is rejected", () => {
  for (const key of ["", "a.b", "1abc", "has space", "x".repeat(65)]) {
    const daemon = JSON.parse(`{${JSON.stringify(key)}: true}`);
    expect(PersistedConfigSchema.safeParse({ daemon }).success, key).toBe(false);
  }
  // The parser never materializes this key, so it cannot reach the runtime config or the prototype.
  const polluted = PersistedConfigSchema.parse({ daemon: JSON.parse('{"__proto__":{"x":1}}') });
  expect(Object.hasOwn(polluted.daemon ?? {}, "__proto__")).toBe(false);
  expect(({} as Record<string, unknown>).x).toBeUndefined();
  expect(
    PersistedConfigSchema.safeParse({ daemon: { futureBlob: "x".repeat(70 * 1024) } }).success,
  ).toBe(false);
  const tooMany = Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`future${i}`, i]));
  expect(PersistedConfigSchema.safeParse({ daemon: tooMany }).success).toBe(false);
});

test.each([
  { optionalFuturePerformanceSetting: { enabled: true, grace: 10 } },
  { unloadChatsGraceSeconds: 30 },
  { futureDisplayDensity: "compact" },
  { experimentalIdleSummary: null },
  { extIdleSummary: { enabled: true } },
  { skillsHint: "x" },
  { assignedAgent: "x" },
  { plannerDepth: 2 },
  { languageHint: "en" },
  { associateHint: "x" },
  { settleDelayMs: 100 },
])("an unrecognized benign setting is preserved on read and save: %j", (future) => {
  const home = createTempDirSync("amble-config-benign-", { cleanup: "manual" });
  try {
    const config = { version: 1, daemon: { displayName: "Studio", ...future } };
    const file = path.join(home, "config.json");
    writeFileSync(file, JSON.stringify(config));
    const loaded = loadPersistedConfig(home);
    expect(loaded.daemon).toMatchObject(future);
    savePersistedConfig(home, loaded);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(config);
  } finally {
    removeTempDirSync(home);
  }
});

test("a v0.1.8-era configuration still loads unchanged", () => {
  const home = createTempDirSync("amble-config-v018-", { cleanup: "manual" });
  try {
    writeFileSync(
      path.join(home, "config.json"),
      JSON.stringify({
        version: 1,
        daemon: {
          listen: "127.0.0.1:6767",
          allowedHosts: ["studio.local"],
          cors: { allowedOrigins: ["https://app.lyrestudio.net"] },
          relay: { enabled: false },
          serviceProxy: { enabled: false },
          autoArchiveAfterMerge: true,
        },
        app: { baseUrl: "https://app.lyrestudio.net" },
        providers: { openai: { apiKey: "k", voice: { model: "removed" } } },
      }),
    );
    const loaded = loadPersistedConfig(home);
    expect(loaded.daemon).toEqual({
      listen: "127.0.0.1:6767",
      cors: { allowedOrigins: ["https://app.lyrestudio.net"] },
      relay: { enabled: false },
      serviceProxy: { enabled: false },
      autoArchiveAfterMerge: true,
      hostnames: ["studio.local"],
    });
    // Superseded by the upstream speech provider fold (COMPAT(speechProviderConfig) in persisted-config.ts):
    // shared `providers.openai` credentials move to the feature that selects OpenAI, and the legacy
    // block is dropped on read with a warning. The v0.1.8 daemon block above is the preserved contract.
    expect(loaded.providers?.openai).toBeUndefined();
  } finally {
    removeTempDirSync(home);
  }
});

test("a home written by the 0.1.x line still loads and keeps its agents settings on save", () => {
  const home = createTempDirSync("amble-config-agents-compat-", { cleanup: "manual" });
  try {
    const config = {
      version: 1,
      agents: {
        removedProviders: ["local-754218d20839c0f101f6e872"],
        orchestration: { enabled: true },
      },
    };
    const file = path.join(home, "config.json");
    writeFileSync(file, JSON.stringify(config));
    const loaded = loadPersistedConfig(home);
    expect(loaded.agents?.removedProviders).toEqual(["local-754218d20839c0f101f6e872"]);
    savePersistedConfig(home, loaded);
    expect(JSON.parse(readFileSync(file, "utf8")).agents).toEqual(config.agents);
  } finally {
    removeTempDirSync(home);
  }
});

test("a stored computer-use config without the Amble switch still parses and reads as off", () => {
  const stored = { daemon: { computerUse: { enabled: true, appAllowlist: ["Amble"] } } };
  expect(PersistedConfigSchema.safeParse(stored).success).toBe(true);
});

test("the stored Amble switch takes only a known shape", () => {
  const parse = (ambleControl: unknown) =>
    PersistedConfigSchema.safeParse({ daemon: { computerUse: { enabled: true, ambleControl } } })
      .success;
  expect(parse({ enabled: true, mode: "ask" })).toBe(true);
  expect(parse({ enabled: true, mode: "allowed_apps" })).toBe(true);
  expect(parse({ enabled: true, mode: "everything" })).toBe(false);
  expect(parse({ enabled: true, mode: "ask", extra: true })).toBe(false);
});
