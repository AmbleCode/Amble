// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import path from "node:path";
import pino from "pino";
import { afterEach, describe, expect, test } from "vitest";

import type {
  ManagedProcessRecord,
  ManagedProcessRecordInput,
  ManagedProcessRegistry,
  ManagedProcessReapResult,
} from "./managed-processes/managed-processes.js";
import { createAmbleDaemon, type AmbleDaemonConfig } from "./bootstrap.js";
import { BuiltinPluginLoader } from "./plugins/builtin/index.js";
import { createTestAgentClients } from "./test-utils/fake-agent-client.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

let tempRoot: string | null = null;

afterEach(async () => {
  if (tempRoot) {
    await removeTempDir(tempRoot);
  }
  tempRoot = null;
});

describe("daemon managed process bootstrap", () => {
  test("reaps stale helper process records during daemon bootstrap", async () => {
    tempRoot = await createTempDir("amble-managed-bootstrap-", { cleanup: "manual" });
    const ambleHome = path.join(tempRoot, ".amble");
    const managedProcesses = new FakeManagedProcesses();
    const daemon = await createAmbleDaemon(
      {
        listen: "127.0.0.1:0",
        ambleHome,
        corsAllowedOrigins: [],
        hostnames: true,
        mcpEnabled: false,
        mcpDebug: false,
        agentClients: createTestAgentClients(),
        agentStoragePath: path.join(ambleHome, "agents"),
        relayEnabled: false,
        appBaseUrl: "https://app.lyrestudio.net",
        managedProcesses,
      } as AmbleDaemonConfig,
      pino({ level: "silent" }),
      {
        builtinPlugins: new BuiltinPluginLoader(undefined, []),
        lazyTerminalWorker: true,
      },
    );

    try {
      expect(managedProcesses.reapCount).toBe(1);
    } finally {
      await daemon.stop().catch(() => undefined);
    }
  });
});

class FakeManagedProcesses implements ManagedProcessRegistry {
  reapCount = 0;

  async record(input: ManagedProcessRecordInput): Promise<ManagedProcessRecord> {
    return {
      id: "unused",
      ...input,
      metadata: input.metadata ?? {},
      identity: { commandLine: null, startedAt: null },
      createdAt: "unused",
    };
  }

  async remove(): Promise<void> {}

  async list(): Promise<ManagedProcessRecord[]> {
    return [];
  }

  async reapStale(): Promise<ManagedProcessReapResult> {
    this.reapCount += 1;
    return {
      checked: 1,
      dead: 0,
      mismatched: 0,
      removed: 1,
      terminated: 1,
      errors: [],
    };
  }
}
