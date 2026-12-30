import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  loadPersistedConfig,
  readPersistedConfig,
  type PersistedConfig,
} from "../../../server/persisted-config.js";
import { resolveConfigFromPersisted } from "../../../server/config.js";
import { ProviderSnapshotManager } from "../../../server/agent/provider-snapshot-manager.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

function homeWith(saved?: unknown): string {
  const directory = createTempDirSync("amble-provider-defaults-", { cleanup: "manual" });
  homes.push(directory);
  if (saved) writeFileSync(join(directory, "config.json"), JSON.stringify(saved));
  return directory;
}

const UNMANAGED = ["claude", "codex", "copilot", "opencode", "pi", "omp"];
const seeded = () => Object.fromEntries(UNMANAGED.map((id) => [id, { enabled: false }]));
const pending = (providers: unknown) => ({
  version: 1,
  agents: { initialProviderChecksPending: true, providers },
});

test("a new home saves no provider choices, so every unmanaged provider is on", async () => {
  const directory = homeWith();
  const persisted: PersistedConfig = loadPersistedConfig(directory);
  expect(persisted.agents).toBeUndefined();
  const config = resolveConfigFromPersisted(directory, persisted, { env: {} });
  const manager = new ProviderSnapshotManager({
    logger: createTestLogger(),
    providerOverrides: config.providerOverrides,
  });
  try {
    const entries = manager.getSnapshot().records.map(({ entry }) => entry);
    for (const provider of ["claude", "codex", "copilot", "opencode"])
      expect(entries.find((entry) => entry.provider === provider)?.enabled).toBe(true);
  } finally {
    await manager.shutdown();
  }
});

test("a pending home with nothing turned on loses the seeded off entries", () => {
  const custom = { enabled: false, command: ["custom-codex"] };
  const directory = homeWith(pending({ ...seeded(), codex: custom }));

  const config = readPersistedConfig(directory);

  expect(config.agents?.initialProviderChecksPending).toBeUndefined();
  // An entry the person changed is theirs; the untouched seeds are gone.
  expect(config.agents?.providers).toEqual({ codex: custom });
});

test("a pending home with a provider turned on keeps every saved setting", () => {
  const providers = { ...seeded(), claude: { enabled: true } };
  const directory = homeWith(pending(providers));

  const config = readPersistedConfig(directory);

  expect(config.agents).toEqual({ providers });
});

test("a home that is not pending keeps its off choices", () => {
  const providers = { codex: { enabled: false }, claude: { enabled: false } };
  const directory = homeWith({ version: 1, agents: { providers } });

  expect(readPersistedConfig(directory).agents).toEqual({ providers });
});
