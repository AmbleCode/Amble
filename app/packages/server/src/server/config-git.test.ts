// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";

import { loadConfig } from "./config.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

const roots: string[] = [];

async function createHome(config: object = {}): Promise<string> {
  const home = await createTempDir("paseo-config-git-", { cleanup: "manual" });
  roots.push(home);
  await writeFile(path.join(home, "config.json"), JSON.stringify(config));
  return home;
}

describe("daemon Git process config", () => {
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
  });

  test("defaults the global process limits", async () => {
    const home = await createHome();

    expect(loadConfig(home, { env: {} }).git).toEqual({
      maxProcessesPerSecond: 64,
      maxProcessConcurrency: 8,
    });
  });

  test("loads both limits from daemon.git", async () => {
    const home = await createHome({
      daemon: {
        git: {
          maxProcessesPerSecond: 5,
          maxProcessConcurrency: 4,
        },
      },
    });

    expect(loadConfig(home, { env: {} }).git).toEqual({
      maxProcessesPerSecond: 5,
      maxProcessConcurrency: 4,
    });
  });

  test("new environment variables override config.json", async () => {
    const home = await createHome({
      daemon: {
        git: {
          maxProcessesPerSecond: 5,
          maxProcessConcurrency: 4,
        },
      },
    });

    expect(
      loadConfig(home, {
        env: {
          PASEO_GIT_MAX_PROCESSES_PER_SECOND: "12",
          PASEO_GIT_MAX_PROCESS_CONCURRENCY: "6",
        },
      }).git,
    ).toEqual({
      maxProcessesPerSecond: 12,
      maxProcessConcurrency: 6,
    });
  });

  test("accepts legacy PASEO_GIT_CONCURRENCY below the renamed variable", async () => {
    const home = await createHome();

    expect(
      loadConfig(home, {
        env: {
          PASEO_GIT_CONCURRENCY: "3",
        },
      }).git?.maxProcessConcurrency,
    ).toBe(3);
    expect(
      loadConfig(home, {
        env: {
          PASEO_GIT_CONCURRENCY: "3",
          PASEO_GIT_MAX_PROCESS_CONCURRENCY: "7",
        },
      }).git?.maxProcessConcurrency,
    ).toBe(7);
  });
});
