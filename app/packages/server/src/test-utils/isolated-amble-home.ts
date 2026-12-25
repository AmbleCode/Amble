import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll } from "vitest";

export function isolateAmbleHome(): void {
  let previousHome: string | undefined;
  let home: string | undefined;

  beforeAll(async () => {
    previousHome = process.env.AMBLE_HOME;
    home = await mkdtemp(path.join(tmpdir(), "amble-test-home-"));
    process.env.AMBLE_HOME = home;
  });

  afterAll(async () => {
    if (previousHome === undefined) {
      delete process.env.AMBLE_HOME;
    } else {
      process.env.AMBLE_HOME = previousHome;
    }
    if (home) {
      await rm(home, { recursive: true, force: true, maxRetries: 3 });
    }
  });
}
