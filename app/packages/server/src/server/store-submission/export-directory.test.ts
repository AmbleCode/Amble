import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { defaultNativeExportDirectory } from "./session.js";

describe("defaultNativeExportDirectory", () => {
  let userHome: string;

  beforeEach(async () => {
    userHome = await mkdtemp(path.join(tmpdir(), "amble-exports-"));
  });
  afterEach(async () => {
    await rm(userHome, { recursive: true, force: true });
  });

  // Writing to ~/.amble would make it the default home and hide a kept ~/.lyre-foundation.
  test("keeps exports in the daemon home in use", () => {
    const daemonHome = path.join(userHome, ".lyre-foundation");
    expect(defaultNativeExportDirectory(userHome, daemonHome)).toBe(
      path.join(daemonHome, "native-exports"),
    );
  });

  test("keeps using the folder an earlier build already exported to", async () => {
    const legacy = path.join(userHome, ".paseo", "native-exports");
    await mkdir(legacy, { recursive: true });
    expect(defaultNativeExportDirectory(userHome, path.join(userHome, ".amble"))).toBe(legacy);
  });
});
