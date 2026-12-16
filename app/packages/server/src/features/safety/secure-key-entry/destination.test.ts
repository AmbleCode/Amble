import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { gitWouldTrack, resolveDestination, writeValues, type Destination } from "./destination.js";

let base: string;
let root: string;
let outside: string;
const open = () => false;

beforeEach(() => {
  base = realpathSync(mkdtempSync(path.join(tmpdir(), "amble-key-dest-")));
  root = path.join(base, "workspace");
  outside = path.join(base, "outside");
  mkdirSync(root);
  mkdirSync(outside);
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

// Junctions need no privilege on Windows; elsewhere the type is ignored.
const linkFolder = (target: string, at: string) => symlinkSync(target, at, "junction");
function canLinkFiles(): boolean {
  const dir = mkdtempSync(path.join(tmpdir(), "amble-key-link-"));
  try {
    writeFileSync(path.join(dir, "a"), "");
    symlinkSync(path.join(dir, "a"), path.join(dir, "b"), "file");
    return true;
  } catch {
    return false;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const fileLinks = canLinkFiles();

async function resolved(requested = ".env"): Promise<Destination> {
  const result = await resolveDestination(root, requested, open);
  if (!result.ok) throw new Error(result.code);
  return result.destination;
}

describe("resolveDestination", () => {
  test.each([".env", ".env.local", ".env.production.local", "api.env"])(
    "allows %s",
    async (name) => {
      expect(await resolved(name)).toEqual({
        root,
        absolute: path.join(root, name),
        relative: name,
      });
    },
  );

  test("allows a file in an existing subfolder, and an absolute path inside", async () => {
    mkdirSync(path.join(root, "web"));
    expect((await resolved("web/.env")).relative).toBe("web/.env");
    expect((await resolved(path.join(root, "web", ".env"))).relative).toBe("web/.env");
  });

  test.each([
    ["../.env", "outside_workspace"],
    ["../outside/.env", "outside_workspace"],
    ["web/../../.env", "outside_workspace"],
    ["", "not_a_dotenv_file"],
    [".", "outside_workspace"],
    ["package.json", "not_a_dotenv_file"],
    [".envrc", "not_a_dotenv_file"],
    [".env.", "not_a_dotenv_file"],
    [".env:stream", "not_a_dotenv_file"],
    [".env\0.txt", "not_a_dotenv_file"],
    [".git/.env", "protected"],
    ["missing/.env", "folder_missing"],
  ])("refuses %j (%s)", async (requested, code) => {
    expect(await resolveDestination(root, requested, open)).toEqual({ ok: false, code });
  });

  test("refuses an absolute path outside", async () => {
    expect(await resolveDestination(root, path.join(outside, ".env"), open)).toEqual({
      ok: false,
      code: "outside_workspace",
    });
  });

  test("refuses a sibling whose name starts with the folder's name", async () => {
    mkdirSync(`${root}-evil`);
    expect(await resolveDestination(root, path.join(`${root}-evil`, ".env"), open)).toEqual({
      ok: false,
      code: "outside_workspace",
    });
  });

  test("refuses a linked folder that leads outside", async () => {
    linkFolder(outside, path.join(root, "config"));
    expect(await resolveDestination(root, "config/.env", open)).toEqual({
      ok: false,
      code: "symlink",
    });
  });

  test("refuses a linked folder even when it leads back inside", async () => {
    mkdirSync(path.join(root, "real"));
    linkFolder(path.join(root, "real"), path.join(root, "alias"));
    expect(await resolveDestination(root, "alias/.env", open)).toEqual({
      ok: false,
      code: "symlink",
    });
  });

  test.runIf(fileLinks)("refuses a .env that is a link, live or dangling", async () => {
    writeFileSync(path.join(outside, "target"), "A=1\n");
    symlinkSync(path.join(outside, "target"), path.join(root, ".env"), "file");
    symlinkSync(path.join(outside, "nothing"), path.join(root, ".env.local"), "file");
    for (const name of [".env", ".env.local"])
      expect(await resolveDestination(root, name, open)).toEqual({ ok: false, code: "symlink" });
  });

  test("refuses a folder named .env", async () => {
    mkdirSync(path.join(root, ".env"));
    expect(await resolveDestination(root, ".env", open)).toEqual({ ok: false, code: "not_a_file" });
  });

  test("refuses what the host calls protected", async () => {
    expect(await resolveDestination(root, ".env", () => true)).toEqual({
      ok: false,
      code: "protected",
    });
  });
});

describe("writeValues", () => {
  const values = new Map([["KEY", "secret-value"]]);
  const write = (displayed: Destination) =>
    writeValues({ cwd: root, displayed, isProtected: open }, values);

  test("creates the file, and leaves no temporary file behind", async () => {
    expect(await write(await resolved())).toEqual({ ok: true });
    expect(readFileSync(path.join(root, ".env"), "utf8")).toBe("KEY='secret-value'\n");
    expect(readdirSync(root)).toEqual([".env"]);
  });

  test("a refused write leaves the file as it was, with no temporary file", async () => {
    writeFileSync(path.join(root, ".env"), "KEY=1\nKEY=2\n");
    expect(await write(await resolved())).toEqual({ ok: false, code: "duplicate_names" });
    expect(readFileSync(path.join(root, ".env"), "utf8")).toBe("KEY=1\nKEY=2\n");
    expect(readdirSync(root)).toEqual([".env"]);
  });

  test("refuses a file that is not UTF-8 instead of rewriting it", async () => {
    const bytes = Buffer.from([0x41, 0x3d, 0xff, 0xfe, 0x0a]);
    writeFileSync(path.join(root, ".env"), bytes);
    expect(await write(await resolved())).toEqual({ ok: false, code: "not_text" });
    expect(readFileSync(path.join(root, ".env"))).toEqual(bytes);
  });

  test("a folder swapped for a link while the card was open is not followed", async () => {
    mkdirSync(path.join(root, "web"));
    const displayed = await resolved("web/.env");
    renameSync(path.join(root, "web"), path.join(root, "web-old"));
    linkFolder(outside, path.join(root, "web"));
    expect(await write(displayed)).toEqual({ ok: false, code: "symlink" });
    expect(readdirSync(outside)).toEqual([]);
  });

  test.runIf(fileLinks)(
    "a .env swapped for a link while the card was open is not followed",
    async () => {
      const displayed = await resolved();
      writeFileSync(path.join(outside, "target"), "untouched\n");
      symlinkSync(path.join(outside, "target"), path.join(root, ".env"), "file");
      expect(await write(displayed)).toEqual({ ok: false, code: "symlink" });
      expect(readFileSync(path.join(outside, "target"), "utf8")).toBe("untouched\n");
    },
  );
});

describe("gitWouldTrack", () => {
  test("is true only for a file Git does not ignore", async () => {
    execFileSync("git", ["init", "--quiet"], { cwd: root });
    writeFileSync(path.join(root, ".gitignore"), ".env.local\n");
    expect(await gitWouldTrack(await resolved(".env"))).toBe(true);
    expect(await gitWouldTrack(await resolved(".env.local"))).toBe(false);
  });
});
