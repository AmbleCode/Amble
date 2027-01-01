import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
import { paseoHome } from "./paseoHome.js";

let userHome: string;

beforeEach(async () => {
  userHome = await createTempDir("amble-usage-home-");
});

afterEach(async () => {
  await removeTempDir(userHome);
});

describe("paseoHome", () => {
  test("reads a data home that an upgrade kept under the earlier name", async () => {
    const previous = path.join(userHome, ".lyre-foundation");
    await mkdir(previous);
    await writeFile(path.join(previous, "server-id"), "id");

    expect(paseoHome({}, userHome)).toBe(previous);
  });

  test("uses ~/.amble for a new install and honours an override", () => {
    expect(paseoHome({}, userHome)).toBe(path.join(userHome, ".amble"));
    expect(paseoHome({ AMBLE_HOME: "~/elsewhere" }, userHome)).toBe(`${userHome}/elsewhere`);
  });
});
