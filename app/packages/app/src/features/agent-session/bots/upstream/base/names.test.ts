// Shared Bots sources carry Amble's wording, not the product names of the projects they come
// from. The names are held here only as SHA-256 digests of their lowercase spelling, so this
// guard does not itself spell them out. The licence file is exempt: it must keep its text.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

interface HashedName {
  length: number;
  sha256: string;
}

const BASE = path.dirname(fileURLToPath(import.meta.url));
const GUARDS = new Set(["layout.test.ts", "names.test.ts"]);
const EXEMPT = /^(?:LICENSE|NOTICE)(?:\.[a-z]+)?$/i;

const SOURCE_PROJECT_NAMES: HashedName[] = [
  { length: 7, sha256: "55569917dab57c4e2784e97e3846c66d7e782be625d30911f218a227e3751a4d" },
  { length: 8, sha256: "6db7f8e52f1e38aff357223b76fee75c385bb919dd8e36d16a1560957e2a2b0a" },
  { length: 7, sha256: "a82d92c43ec805af130d462152d4a1ab9941264bdf25516536e8d69ef263cf7e" },
  { length: 6, sha256: "c8bb362a79ad5f10bc7b95f2761ffcd01c9f6bd536c98522d5aa0a010e7076d9" },
  { length: 10, sha256: "fb0f1c438ff2ebfb0cea885ae63527ffa51fd7106f339f320125afe9cb3ec1fd" },
  { length: 11, sha256: "1fb89a939f36eaf94d79f85f1629c63d390bcd2bd17bf519637b1802ec2f695b" },
  { length: 8, sha256: "425e4607642ee830715025ba98c3a13ea233b768e0071fca5a9773a1512783e0" },
  { length: 8, sha256: "bfd62df003816ed0acf7f06e28041b6775161d33f7cab1cae36f253a9fbddd65" },
];

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** True when any letter-and-digit run in `text` contains one of `names`, ignoring case. */
function mentionsAny(text: string, names: readonly HashedName[]): boolean {
  const lengths = [...new Set(names.map((name) => name.length))];
  const digests = new Set(names.map((name) => `${name.length}:${name.sha256}`));
  for (const run of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    for (const length of lengths) {
      for (let start = 0; start + length <= run.length; start += 1) {
        const window = run.slice(start, start + length);
        if (digests.has(`${length}:${sha256(window)}`)) return true;
      }
    }
  }
  return false;
}

function listFiles(folder: string): string[] {
  return readdirSync(folder).flatMap((entry) => {
    const full = path.join(folder, entry);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

describe("shared Bots sources", () => {
  it("never name a source project outside their licence files", () => {
    const named = listFiles(BASE)
      .filter((file) => !EXEMPT.test(path.basename(file)) && !GUARDS.has(path.basename(file)))
      .filter((file) => {
        const relative = path.relative(BASE, file);
        return (
          mentionsAny(relative, SOURCE_PROJECT_NAMES) ||
          mentionsAny(readFileSync(file, "utf8"), SOURCE_PROJECT_NAMES)
        );
      })
      .map((file) => path.relative(BASE, file));
    expect(named).toEqual([]);
  });

  it("find a hashed name inside identifiers, paths and prose, in any case", () => {
    const sample: HashedName[] = [{ length: 7, sha256: sha256("example") }];
    expect(mentionsAny("const anExampleClient = 1;", sample)).toBe(true);
    expect(mentionsAny("skins/EXAMPLE/model.ts", sample)).toBe(true);
    expect(mentionsAny("an exam-ple of nothing", sample)).toBe(false);
    expect(mentionsAny("", sample)).toBe(false);
  });
});
