import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { classifyCorruptContent, quarantineIfCorrupt } from "./corrupt-file-quarantine.js";

const logger = { warn: vi.fn() } as never;

describe("corrupt file quarantine", () => {
  let dir: string;
  const input = (filePath: string) => ({
    filePath,
    storeDir: dir,
    storeLabel: "test record",
    logger,
  });

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "quarantine-"));
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(dir, { recursive: true, force: true });
  });

  test("only non-empty, all-zero content is corrupt", () => {
    expect(classifyCorruptContent(Buffer.alloc(8))).toBe("all-nul");
    expect(classifyCorruptContent(Buffer.alloc(0))).toBeNull();
    expect(classifyCorruptContent(Buffer.from([0, 0, 1, 0]))).toBeNull();
  });

  test("leaves a file with zero and non-zero bytes in place", async () => {
    for (const [name, bytes] of [
      ["mixed.json", Buffer.concat([Buffer.from('{"ok":true}'), Buffer.alloc(64)])],
      ["leading.json", Buffer.concat([Buffer.alloc(64), Buffer.from("{}")])],
    ] as const) {
      const file = path.join(dir, name);
      await fs.writeFile(file, bytes);
      expect(await quarantineIfCorrupt(input(file))).toBe(false);
      expect(await fs.readFile(file)).toEqual(bytes);
    }
    await expect(fs.stat(path.join(dir, ".quarantine"))).rejects.toMatchObject({ code: "ENOENT" });
  });

  test("two files quarantined in the same millisecond keep distinct names", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    for (let i = 0; i < 2; i += 1) {
      const file = path.join(dir, "dead.json");
      await fs.writeFile(file, Buffer.alloc(32));
      expect(await quarantineIfCorrupt(input(file))).toBe(true);
    }
    expect(await fs.readdir(path.join(dir, ".quarantine"))).toHaveLength(2);
  });

  test("a valid record written just before the move is put back, not quarantined", async () => {
    const file = path.join(dir, "live.json");
    await fs.writeFile(file, Buffer.alloc(32));
    const realRename = fs.rename.bind(fs);
    vi.spyOn(fs, "rename").mockImplementationOnce(async (from, to) => {
      await fs.writeFile(from, '{"valid":true}');
      return realRename(from, to);
    });
    expect(await quarantineIfCorrupt(input(file))).toBe(false);
    expect(await fs.readFile(file, "utf8")).toBe('{"valid":true}');
    expect(await fs.readdir(path.join(dir, ".quarantine"))).toEqual([]);
  });
});
