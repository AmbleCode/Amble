import { readFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import pino from "pino";
import { afterEach, describe, expect, test, vi } from "vitest";

import {
  buildLocalModelProfile,
  localModelProviderId,
} from "../../features/models/local-model/catalog.js";
import type { LocalModelEntry } from "@getpaseo/protocol/local-model-catalog";
import type {
  AgentClient,
  AgentMode,
  AgentModelDefinition,
  AgentProvider,
  FetchCatalogOptions,
} from "./agent-sdk-types.js";
import { ProviderSnapshotManager } from "./provider-snapshot-manager.js";
import { OpenCodeAgentClient } from "./providers/opencode-agent.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

const CAPABILITIES = {
  supportsStreaming: false,
  supportsSessionPersistence: false,
  supportsDynamicModes: false,
  supportsMcpServers: false,
  supportsReasoningStream: false,
  supportsToolInvocations: false,
} as const;

function client(provider: AgentProvider, overrides: Partial<AgentClient> = {}): AgentClient {
  return {
    provider,
    capabilities: CAPABILITIES,
    getCatalogCacheKey: async () => "host",
    async createSession() {
      throw new Error("not implemented");
    },
    async resumeSession() {
      throw new Error("not implemented");
    },
    async fetchCatalog(_options: FetchCatalogOptions) {
      return {
        models: [{ provider, id: "m", label: "M", isSelectable: true }] as AgentModelDefinition[],
        modes: [] as AgentMode[],
      };
    },
    async isAvailable() {
      return true;
    },
    ...overrides,
  } satisfies AgentClient;
}

const TIMEOUT_MESSAGE = "Provider installation check timed out";

/** Only the injected codex client: the real providers' own filesystem checks do not advance with fake time. */
function timeoutLogs(warn: { mock: { calls: unknown[][] } }) {
  return warn.mock.calls.filter(
    ([fields, message]) =>
      message === TIMEOUT_MESSAGE && (fields as { provider?: string }).provider === "codex",
  );
}

function silentLogger() {
  const logger = pino({ level: "silent" });
  const warn = vi.spyOn(logger, "warn");
  return { logger, warn };
}

const quiet = {
  claude: { enabled: false },
  copilot: { enabled: false },
  opencode: { enabled: false },
  pi: { enabled: false },
  "amble-ai": { enabled: false },
};

async function flush(ms = 1): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

function codexEntry(manager: ProviderSnapshotManager) {
  return manager.getSnapshot().records.find(({ entry }) => entry.provider === "codex")!.entry;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("provider installation checks", () => {
  test("one check serves repeated snapshot reads and warm-ups; a forced refresh runs a real one", async () => {
    const checkInstallation = vi.fn(async () => true);
    const manager = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      providerOverrides: quiet,
      extraClients: { codex: client("codex", { checkInstallation }) },
    });
    try {
      await manager.getProvider({ provider: "codex", wait: true });
      expect(checkInstallation).toHaveBeenCalledTimes(1);
      for (let index = 0; index < 5; index += 1) {
        manager.getSnapshot();
        await manager.warmUpSnapshotForCwd({ providers: ["codex"] });
        await manager.warmUpSnapshotForCwd({ cwd: "/tmp/other", providers: ["codex"] });
      }
      expect(checkInstallation).toHaveBeenCalledTimes(1);

      await manager.refreshSettingsSnapshot({ providers: ["codex"] });
      expect(checkInstallation).toHaveBeenCalledTimes(2);
      await manager.refreshSnapshotForCwd({ cwd: "/tmp/other", providers: ["codex"] });
      expect(checkInstallation).toHaveBeenCalledTimes(3);
    } finally {
      manager.destroy();
    }
  });

  test("overlapping loads of one provider share a single check", async () => {
    let release: (installed: boolean) => void = () => {};
    const checkInstallation = vi.fn(() => new Promise<boolean>((resolve) => (release = resolve)));
    const manager = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      providerOverrides: quiet,
      extraClients: { codex: client("codex", { checkInstallation }) },
    });
    try {
      const loads = [
        manager.warmUpSnapshotForCwd({ providers: ["codex"] }),
        manager.warmUpSnapshotForCwd({ providers: ["codex"] }),
        manager.warmUpSnapshotForCwd({ cwd: "/tmp/a", providers: ["codex"] }),
        manager.warmUpSnapshotForCwd({ cwd: "/tmp/b", providers: ["codex"] }),
      ];
      await new Promise((resolve) => setTimeout(resolve, 5));
      release(true);
      await Promise.all(loads);
      expect(checkInstallation).toHaveBeenCalledTimes(1);
      expect(codexEntry(manager).status).toBe("ready");
    } finally {
      manager.destroy();
    }
  });

  test("a timed-out check is capped at 15 s, logged once, and not repeated until its backoff ends", async () => {
    vi.useFakeTimers();
    const { logger, warn } = silentLogger();
    const checkInstallation = vi.fn(() => new Promise<boolean>(() => {}));
    const manager = new ProviderSnapshotManager({
      logger,
      providerOverrides: quiet,
      extraClients: { codex: client("codex", { checkInstallation }) },
    });
    try {
      const first = manager.warmUpSnapshotForCwd({ providers: ["codex"] });
      await flush(14_999);
      expect(timeoutLogs(warn)).toHaveLength(0);
      await flush(1);
      await first;
      expect(timeoutLogs(warn)).toHaveLength(1);
      expect(timeoutLogs(warn)[0]?.[0]).toMatchObject({ provider: "codex", willRetry: false });
      expect(codexEntry(manager)).toMatchObject({
        status: "error",
        error: "PROVIDER_SETUP_TIMEOUT",
      });

      // Every read warms every provider; none of them may start another check during backoff.
      for (let second = 0; second < 140; second += 1) {
        manager.getSnapshot();
        await manager.warmUpSnapshotForCwd({ providers: ["codex"] });
        await flush(1_000);
      }
      expect(checkInstallation).toHaveBeenCalledTimes(1);
      expect(timeoutLogs(warn)).toHaveLength(1);

      // Past the 150 s first backoff step a read may probe again.
      await flush(20_000);
      const retry = manager.warmUpSnapshotForCwd({ providers: ["codex"] });
      await flush(15_000);
      await retry;
      expect(checkInstallation).toHaveBeenCalledTimes(2);
    } finally {
      manager.destroy();
    }
  });

  test("a manual refresh bypasses the failure backoff and recovers", async () => {
    vi.useFakeTimers();
    let installed: boolean | "hang" = "hang";
    const checkInstallation = vi.fn(() =>
      installed === "hang" ? new Promise<boolean>(() => {}) : Promise.resolve(installed),
    );
    const manager = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      providerOverrides: quiet,
      extraClients: { codex: client("codex", { checkInstallation }) },
    });
    try {
      const first = manager.warmUpSnapshotForCwd({ providers: ["codex"] });
      await flush(15_000);
      await first;
      expect(codexEntry(manager).status).toBe("error");

      installed = true;
      await manager.refreshSettingsSnapshot({ providers: ["codex"] });
      expect(checkInstallation).toHaveBeenCalledTimes(2);
      expect(codexEntry(manager).status).toBe("ready");
    } finally {
      manager.destroy();
    }
  });

  test("at most three background installation checks run at once", async () => {
    const providers = ["codex", "claude", "opencode", "pi", "copilot"] as const;
    let running = 0;
    let peak = 0;
    const releases: Array<() => void> = [];
    const track = (): Promise<boolean> =>
      new Promise<boolean>((resolve) => {
        running += 1;
        peak = Math.max(peak, running);
        releases.push(() => {
          running -= 1;
          resolve(true);
        });
      });
    const extraClients = Object.fromEntries(
      providers.map((provider) => [provider, client(provider, { checkInstallation: track })]),
    );
    const manager = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      extraClients,
    });
    try {
      const warmed = manager.warmUpSnapshotForCwd({ providers: [...providers] });
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(running).toBe(3);
      while (releases.length > 0) {
        releases.shift()!();
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
      await warmed;
      expect(peak).toBe(3);
    } finally {
      manager.destroy();
    }
  });

  test("a settled catalogue is not re-inspected on reads; a vanished CLI is noticed once the answer expires", async () => {
    vi.useFakeTimers();
    let installed = true;
    const checkInstallation = vi.fn(async () => installed);
    const getCatalogCacheKey = vi.fn(async () => "host");
    const fetchCatalog = vi.fn(client("codex").fetchCatalog);
    const manager = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      providerOverrides: quiet,
      extraClients: {
        codex: client("codex", { checkInstallation, getCatalogCacheKey, fetchCatalog }),
      },
    });
    try {
      await manager.warmUpSnapshotForCwd({ providers: ["codex"] });
      expect(codexEntry(manager).status).toBe("ready");
      expect(checkInstallation).toHaveBeenCalledTimes(1);

      // Within the remembered answer nothing is inspected and the catalogue is served as is.
      await flush(30_000);
      await manager.warmUpSnapshotForCwd({ providers: ["codex"] });
      expect(checkInstallation).toHaveBeenCalledTimes(1);
      expect(fetchCatalog).toHaveBeenCalledTimes(1);

      // After it expires one background check runs, off the read path; the entry stays ready.
      installed = true;
      await flush(31_000);
      await manager.warmUpSnapshotForCwd({ providers: ["codex"] });
      await flush(1);
      expect(checkInstallation).toHaveBeenCalledTimes(2);
      expect(codexEntry(manager).status).toBe("ready");
      expect(fetchCatalog).toHaveBeenCalledTimes(1);

      // The CLI is removed: the next expiry notices and withdraws the catalogue.
      installed = false;
      await flush(61_000);
      await manager.warmUpSnapshotForCwd({ providers: ["codex"] });
      await flush(1);
      expect(codexEntry(manager)).toMatchObject({ status: "unavailable", notInstalled: true });
      expect(fetchCatalog).toHaveBeenCalledTimes(1);
    } finally {
      manager.destroy();
    }
  });

  test("key-based and local profiles read their base CLI's answer instead of running their own check", async () => {
    const baseCheck = vi
      .spyOn(OpenCodeAgentClient.prototype, "checkInstallation")
      .mockResolvedValue(true);
    vi.spyOn(OpenCodeAgentClient.prototype, "isAvailable").mockResolvedValue(false);
    const qwen: LocalModelEntry = {
      key: "ollama:qwen",
      modelId: "qwen2.5-coder:14b",
      displayName: "Qwen Coder",
      provider: "ollama",
      baseUrl: "http://127.0.0.1:11434/v1",
      location: "computer",
      capabilities: { text: true, tools: true },
      status: "available",
      validation: "metadata",
    };
    const localId = localModelProviderId(qwen);
    const manager = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      providerOverrides: {
        opencode: { enabled: true },
        "direct-key-go": {
          extends: "opencode",
          label: "Go key",
          enabled: true,
          params: { ambleDirectKey: true, ambleDirectKeyProvider: "opencode-go" },
          env: { OPENCODE_API_KEY: "private-test-key" },
        },
        [localId]: buildLocalModelProfile(
          { address: "http://127.0.0.1:11434/v1", provider: "ollama" },
          qwen,
        ),
      },
    });
    try {
      await manager.warmUpSnapshotForCwd({ providers: ["opencode", "direct-key-go", localId] });
      expect(baseCheck).toHaveBeenCalledTimes(1);

      // A forced refresh of only the derived profile still performs a real check.
      await manager.refreshSettingsSnapshot({ providers: ["direct-key-go"] });
      expect(baseCheck).toHaveBeenCalledTimes(2);
    } finally {
      manager.destroy();
    }
  });

  test("key-based profiles still report a missing base CLI and are not failed by a base timeout", async () => {
    vi.useFakeTimers();
    const baseCheck = vi
      .spyOn(OpenCodeAgentClient.prototype, "checkInstallation")
      .mockResolvedValue(false);
    vi.spyOn(OpenCodeAgentClient.prototype, "isAvailable").mockResolvedValue(false);
    const { logger, warn } = silentLogger();
    const manager = new ProviderSnapshotManager({
      logger,
      providerOverrides: {
        opencode: { enabled: true },
        "direct-key-go": {
          extends: "opencode",
          label: "Go key",
          enabled: true,
          params: { ambleDirectKey: true, ambleDirectKeyProvider: "opencode-go" },
          env: { OPENCODE_API_KEY: "private-test-key" },
        },
      },
    });
    try {
      await manager.warmUpSnapshotForCwd({ providers: ["opencode", "direct-key-go"] });
      const entries = manager.getSnapshot().records.map(({ entry }) => entry);
      expect(entries.find((entry) => entry.provider === "opencode")?.notInstalled).toBe(true);
      expect(entries.find((entry) => entry.provider === "direct-key-go")?.notInstalled).toBe(true);
      expect(warn.mock.calls.some(([, message]) => /base CLI/.test(String(message)))).toBe(true);
      expect(baseCheck).toHaveBeenCalledTimes(1);
    } finally {
      manager.destroy();
    }

    baseCheck.mockImplementation(() => new Promise<boolean>(() => {}));
    const timedOut = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      providerOverrides: {
        opencode: { enabled: true },
        "direct-key-go": {
          extends: "opencode",
          label: "Go key",
          enabled: true,
          params: { ambleDirectKey: true, ambleDirectKeyProvider: "opencode-go" },
          env: { OPENCODE_API_KEY: "private-test-key" },
        },
      },
    });
    try {
      const warmed = timedOut.warmUpSnapshotForCwd({ providers: ["opencode", "direct-key-go"] });
      await flush(15_000);
      await warmed;
      const entries = timedOut.getSnapshot().records.map(({ entry }) => entry);
      expect(entries.find((entry) => entry.provider === "opencode")?.error).toBe(
        "PROVIDER_SETUP_TIMEOUT",
      );
      expect(entries.find((entry) => entry.provider === "direct-key-go")?.error).not.toBe(
        "PROVIDER_SETUP_TIMEOUT",
      );
    } finally {
      timedOut.destroy();
    }
  });

  test("setup reflects the machine now and refreshes what snapshots remember", async () => {
    let installed = false;
    const checkInstallation = vi.fn(async () => installed);
    const manager = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      providerOverrides: quiet,
      extraClients: { codex: client("codex", { checkInstallation }) },
    });
    try {
      await manager.warmUpSnapshotForCwd({ providers: ["codex"] });
      expect(codexEntry(manager).notInstalled).toBe(true);
      installed = true;
      expect(await manager.resolveProviderSetup("codex")).toMatchObject({ installed: true });
      expect(checkInstallation).toHaveBeenCalledTimes(2);
      // The newer answer is what later warm-ups consult.
      await manager.warmUpSnapshotForCwd({ cwd: "/tmp/elsewhere", providers: ["codex"] });
      expect(checkInstallation).toHaveBeenCalledTimes(2);
      expect(
        manager
          .getSnapshot("/tmp/elsewhere")
          .records.find(({ entry }) => entry.provider === "codex")?.entry.status,
      ).toBe("ready");
    } finally {
      manager.destroy();
    }
  });

  test("a CLI that was found keeps a new project's launch from waiting on a hung check", async () => {
    vi.useFakeTimers();
    let hang = false;
    const checkInstallation = vi.fn(() =>
      hang ? new Promise<boolean>(() => {}) : Promise.resolve(true),
    );
    const manager = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      providerOverrides: quiet,
      extraClients: { codex: client("codex", { checkInstallation }) },
    });
    try {
      await manager.warmUpSnapshotForCwd({ providers: ["codex"] });
      hang = true;
      await flush(61_000);

      let settled = false;
      const launch = manager
        .listModels({ provider: "codex", cwd: "/tmp/new-project", wait: true })
        .finally(() => (settled = true));
      await flush(1);
      expect(settled).toBe(true);
      await expect(launch).resolves.toHaveLength(1);
      expect(checkInstallation).toHaveBeenCalledTimes(2);

      // The background check times out; the earlier answer still stands.
      await flush(15_000);
      await expect(
        manager.listModels({ provider: "codex", cwd: "/tmp/another", wait: true }),
      ).resolves.toHaveLength(1);
      // An explicit setup request is still a real check and still reports the timeout.
      const setup = manager.resolveProviderSetup("codex");
      const rejected = expect(setup).rejects.toThrow("PROVIDER_SETUP_TIMEOUT");
      await flush(120_000);
      await rejected;
    } finally {
      manager.destroy();
    }
  });

  test("a launch does not wait for a catalogue refresh when a ready one is published", async () => {
    let hang = false;
    const fetchCatalog = vi.fn((options: FetchCatalogOptions) =>
      hang ? new Promise<never>(() => {}) : client("codex").fetchCatalog(options),
    );
    const manager = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      providerOverrides: quiet,
      extraClients: { codex: client("codex", { fetchCatalog }) },
    });
    try {
      await manager.warmUpSnapshotForCwd({ providers: ["codex"] });
      hang = true;
      void manager.refreshSettingsSnapshot({ providers: ["codex"] });
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(fetchCatalog).toHaveBeenCalledTimes(2);

      const outcome = await Promise.race([
        manager.listModels({ provider: "codex", wait: true }),
        new Promise((resolve) => setTimeout(() => resolve("waited"), 500)),
      ]);
      expect(outcome).toHaveLength(1);
    } finally {
      manager.destroy();
    }
  });

  test("a first check that timed out because the event loop stalled does not fail the load", async () => {
    vi.useFakeTimers();
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    const checkInstallation = vi.fn(() => new Promise<boolean>(() => {}));
    const manager = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      providerOverrides: quiet,
      extraClients: { codex: client("codex", { checkInstallation }) },
    });
    try {
      const load = manager.warmUpSnapshotForCwd({ providers: ["codex"] });
      // Both windows fire a second late.
      for (let window = 0; window < 2; window += 1) {
        await flush(1);
        clock += 16_000;
        await flush(15_000);
      }
      await load;
      expect(codexEntry(manager).status).toBe("ready");
    } finally {
      manager.destroy();
    }
  });

  /** A first host run that saves codex's model list, as the daemon does before a restart. */
  async function savedCatalogHost(): Promise<{ cachePath: string; dispose: () => Promise<void> }> {
    const dir = await createTempDir("amble-last-good-catalog-", { cleanup: "manual" });
    const cachePath = path.join(dir, "provider-catalogs.json");
    const first = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      providerOverrides: quiet,
      extraClients: { codex: client("codex") },
      catalogCachePath: cachePath,
    });
    await first.warmUpSnapshotForCwd({ providers: ["codex"] });
    await vi.waitFor(async () => expect(await readFile(cachePath, "utf8")).toContain('"codex"'));
    first.destroy();
    return { cachePath, dispose: () => removeTempDir(dir) };
  }

  const refreshedCatalog = async () => ({
    models: ["m", "n"].map((id) => ({ provider: "codex", id, label: id, isSelectable: true })),
    modes: [] as AgentMode[],
  });

  test("a restarted host lists the last good models at once, marked stale, then refreshes", async () => {
    const saved = await savedCatalogHost();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const second = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      providerOverrides: quiet,
      extraClients: {
        codex: client("codex", {
          checkInstallation: async () => {
            await gate;
            return true;
          },
          fetchCatalog: async () => {
            await gate;
            return refreshedCatalog();
          },
        }),
      },
      catalogCachePath: saved.cachePath,
    });
    try {
      const outcome = await Promise.race([
        second.listModels({ provider: "codex", wait: true }),
        new Promise((resolve) => setTimeout(() => resolve("waited"), 500)),
      ]);
      expect(outcome).toHaveLength(1);
      expect(codexEntry(second)).toMatchObject({ status: "ready", stale: true });

      release();
      await vi.waitFor(() => expect(codexEntry(second).models).toHaveLength(2));
      expect(codexEntry(second).stale).toBeUndefined();
    } finally {
      second.destroy();
      await saved.dispose();
    }
  });

  test("a restarted host drops the saved models when the provider no longer runs", async () => {
    const saved = await savedCatalogHost();
    const second = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      providerOverrides: quiet,
      extraClients: { codex: client("codex", { isAvailable: async () => false }) },
      catalogCachePath: saved.cachePath,
    });
    try {
      await second.warmUpSnapshotForCwd({ providers: ["codex"] });
      await vi.waitFor(() => expect(codexEntry(second).status).toBe("unavailable"));
      expect(codexEntry(second).models).toBeUndefined();
    } finally {
      second.destroy();
      await saved.dispose();
    }
  });

  test("a configuration change forgets the remembered answer for that provider", async () => {
    let installed = false;
    const checkInstallation = vi.fn(async () => installed);
    const manager = new ProviderSnapshotManager({
      logger: pino({ level: "silent" }),
      providerOverrides: quiet,
      extraClients: { codex: client("codex", { checkInstallation }) },
    });
    try {
      await manager.warmUpSnapshotForCwd({ providers: ["codex"] });
      expect(codexEntry(manager).notInstalled).toBe(true);
      installed = true;
      manager.applyMutableProviderConfig({
        codex: { enabled: true, label: "Codex renamed" },
      } as never);
      await manager.warmUpSnapshotForCwd({ providers: ["codex"] });
      expect(checkInstallation.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(codexEntry(manager).status).toBe("ready");
    } finally {
      manager.destroy();
    }
  });
});
