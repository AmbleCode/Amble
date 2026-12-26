import { describe, expect, test } from "vitest";
import { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
import { Writable } from "node:stream";
import pino from "pino";
import path from "node:path";
import { realpathSync } from "node:fs";
import { OpenCodeServerManager } from "./server-manager.js";
import type { OpenCodeEventConsumer } from "./event-consumer.js";
import { openCodeAccountEnv } from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

describe("OpenCode account process diagnostics", () => {
  test("managed startup failures and stderr never expose native paths, tokens or process output", async () => {
    const root = realpathSync(createTempDirSync("ocp-", { cleanup: "manual" }));
    const records: string[] = [];
    const logger = pino(
      { level: "debug" },
      new Writable({
        write(chunk, _encoding, done) {
          records.push(String(chunk));
          done();
        },
      }),
    );
    const processFixture = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      exitCode: null as number | null,
      signalCode: null,
      pid: 12345,
    });
    const manager = new OpenCodeServerManager({
      logger,
      runtimeSettings: {
        env: openCodeAccountEnv(
          path.join(root, "cli-account-11111111-1111-4111-8111-111111111111"),
          "openai",
        ),
      },
      resolveHomeDir: () => root,
      portAllocator: async () => 49789,
      resolveCommandPrefix: async () => ({ command: "fixture-native-opencode", args: [] }),
      createEventSource: () =>
        ({ close: async () => undefined }) as unknown as OpenCodeEventConsumer,
      spawnServerProcess: () => {
        queueMicrotask(() => {
          processFixture.stderr.emit(
            "data",
            Buffer.from(`${root} fixture-token fixture-native-stderr`),
          );
          processFixture.exitCode = 1;
          processFixture.emit("exit", 1, null);
        });
        return processFixture as unknown as ChildProcess;
      },
      terminateProcess: async () => "terminated",
    });
    try {
      await expect(manager.acquireCurrent()).rejects.toThrow(
        "OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE",
      );
      const serialized = records.join("");
      expect(serialized).not.toContain(root);
      expect(serialized).not.toContain("fixture-token");
      expect(serialized).not.toContain("fixture-native-stderr");
    } finally {
      await manager.shutdown();
      removeTempDirSync(root);
    }
  });
});
