import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { LEGACY_BOTS_DATA_DIRECTORY } from "@getpaseo/protocol/bots-compat-aliases";
import { BOTS_DATA_DIRECTORY, migrateLegacyBotsData } from "./legacy-data-migration.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

// The fixture is the layout 0.2.3 wrote: every Bots store under `<home>/<legacy directory>`.
let home: string;
const logger = { info: vi.fn(), warn: vi.fn() };
const legacy = (...parts: string[]) => path.join(home, LEGACY_BOTS_DATA_DIRECTORY, ...parts);
const current = (...parts: string[]) => path.join(home, BOTS_DATA_DIRECTORY, ...parts);

async function seedOldLayout() {
  await mkdir(legacy("runtime"), { recursive: true });
  await mkdir(legacy("Chords", "Research"), { recursive: true });
  await writeFile(legacy("runtime", "state.json"), '{"paused":false}');
  await writeFile(legacy("published-bots.json"), '{"bots":["a"]}');
  await writeFile(legacy("Chords", "Research", "notes.md"), "kept");
}

beforeEach(async () => {
  home = await createTempDir("bots-data-migration-", { cleanup: "manual" });
  logger.info.mockClear();
  logger.warn.mockClear();
});
afterEach(() => removeTempDir(home));

describe("Bots data written by 0.2.3", () => {
  test("is copied to the current directory and the old one is left untouched", async () => {
    await seedOldLayout();
    await expect(migrateLegacyBotsData(home, logger)).resolves.toEqual({
      found: true,
      complete: true,
    });
    expect(await readFile(current("runtime", "state.json"), "utf8")).toBe('{"paused":false}');
    expect(await readFile(current("published-bots.json"), "utf8")).toBe('{"bots":["a"]}');
    expect(await readFile(current("Chords", "Research", "notes.md"), "utf8")).toBe("kept");
    expect(await readFile(legacy("runtime", "state.json"), "utf8")).toBe('{"paused":false}');
    expect((await readdir(legacy())).sort()).toEqual(["Chords", "published-bots.json", "runtime"]);
  });

  test("a second run changes nothing and never overwrites a newer file", async () => {
    await seedOldLayout();
    await migrateLegacyBotsData(home, logger);
    await writeFile(current("runtime", "state.json"), '{"paused":true}');
    await expect(migrateLegacyBotsData(home, logger)).resolves.toEqual({
      found: true,
      complete: true,
    });
    expect(await readFile(current("runtime", "state.json"), "utf8")).toBe('{"paused":true}');
    expect(await readFile(legacy("runtime", "state.json"), "utf8")).toBe('{"paused":false}');
  });

  test("fills in only what a partial earlier run left out", async () => {
    await seedOldLayout();
    await mkdir(current("runtime"), { recursive: true });
    await writeFile(current("runtime", "state.json"), '{"paused":true}');
    await migrateLegacyBotsData(home, logger);
    expect(await readFile(current("runtime", "state.json"), "utf8")).toBe('{"paused":true}');
    expect(await readFile(current("published-bots.json"), "utf8")).toBe('{"bots":["a"]}');
  });

  test("a home without the old directory is untouched", async () => {
    await expect(migrateLegacyBotsData(home, logger)).resolves.toEqual({
      found: false,
      complete: true,
    });
    expect(await readdir(home)).toEqual([]);
  });
});
