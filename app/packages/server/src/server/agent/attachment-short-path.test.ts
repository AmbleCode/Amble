// Cases adapted from Hermes Agent tests/agent/test_image_replay.py
// test_short_attachment_names_are_usable_and_stable_after_replay (MIT, Copyright (c) 2025 Nous
// Research) at 9245d67c8, rewritten for Amble's uploads folder. Test label: hermes-conduit.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { shortAttachmentPath } from "./attachment-short-path.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function upload(home: string, id: string, name: string, bytes: string): string {
  const directory = join(home, "uploads", `upload_${id}`);
  mkdirSync(directory, { recursive: true });
  const path = join(directory, name);
  writeFileSync(path, bytes);
  return path;
}

const ID_A = "11111111-1111-1111-1111-111111111111";
const ID_B = "22222222-2222-2222-2222-222222222222";

function makeHome(): string {
  const home = mkdtempSync(join(tmpdir(), "amble-short-path-with-a-long-folder-name-"));
  dirs.push(home);
  return home;
}

describe("shortAttachmentPath (hermes-conduit)", () => {
  it("gives the same bytes a shorter absolute alias that stays stable", async () => {
    const home = makeHome();
    const original = upload(home, ID_A, "dashboard_20261221_072001_image_15348c.png", "png-bytes");
    const alias = await shortAttachmentPath(original);
    expect(alias).not.toBe(original);
    expect(alias.length).toBeLessThan(original.length);
    expect(alias.endsWith(".png")).toBe(true);
    expect(readFileSync(alias, "utf8")).toBe("png-bytes");
    expect(basename(alias, ".png").split("-")).toHaveLength(3);
    expect(await shortAttachmentPath(original)).toBe(alias);
  });

  it("never reuses a name owned by a different attachment", async () => {
    const home = makeHome();
    const first = upload(home, ID_A, "photo-with-a-fairly-long-name.png", "one");
    const alias = await shortAttachmentPath(first);
    // Occupy the name the second file would take first.
    const second = upload(home, ID_B, "photo-with-a-fairly-long-name.png", "two");
    const occupied = join(dirname(alias), basename(alias));
    writeFileSync(occupied, "another attachment");
    const secondAlias = await shortAttachmentPath(second);
    expect(readFileSync(occupied, "utf8")).toBe("another attachment");
    expect(readFileSync(secondAlias, "utf8")).toBe("two");
  });

  it("keeps the original path for anything that is not an upload", async () => {
    const home = makeHome();
    const stray = join(home, "notes", "very-long-file-name-that-stays.txt");
    mkdirSync(dirname(stray), { recursive: true });
    writeFileSync(stray, "x");
    expect(await shortAttachmentPath(stray)).toBe(stray);
    expect(await shortAttachmentPath(join(home, "uploads", "upload_bad", "a.txt"))).toBe(
      join(home, "uploads", "upload_bad", "a.txt"),
    );
  });

  it("keeps the original path when the file is missing", async () => {
    const home = makeHome();
    const missing = join(home, "uploads", `upload_${ID_A}`, "gone.png");
    expect(await shortAttachmentPath(missing)).toBe(missing);
  });
});
