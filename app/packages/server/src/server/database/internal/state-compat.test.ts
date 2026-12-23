// Cases adapted from Hermes Agent tests/hermes_cli/test_update_state_compat.py (MIT, Copyright
// (c) 2025 Nous Research) at 52640ec0e: read-only, fails closed to "unverified", reports a
// downgrade. Rewritten for Amble's schema table. Test label: hermes-conduit.
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assessStateCompatibility,
  parseStateRelease,
  readSavedStateFacts,
} from "./state-compat.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function database(rows: [string, number, number][]): string {
  const dir = mkdtempSync(join(tmpdir(), "amble-state-compat-"));
  dirs.push(dir);
  const path = join(dir, "paseo.db");
  const sqlite = process.getBuiltinModule("node:sqlite")!;
  const connection = new sqlite.DatabaseSync(path);
  connection.exec(
    "CREATE TABLE schema_versions (module TEXT PRIMARY KEY, version INTEGER NOT NULL, min_reader_version INTEGER NOT NULL)",
  );
  for (const [module, version, min] of rows)
    connection.prepare("INSERT INTO schema_versions VALUES (?, ?, ?)").run(module, version, min);
  connection.close();
  return path;
}

describe("saved-state compatibility (hermes-conduit)", () => {
  it("reads the stores without touching the file", async () => {
    const path = database([["timeline", 3, 2]]);
    const before = readFileSync(path);
    const mtime = statSync(path).mtimeMs;
    const facts = await readSavedStateFacts(path);
    expect(facts).toEqual({
      state: "read",
      stores: [{ module: "timeline", version: 3, minReaderVersion: 2 }],
    });
    expect(readFileSync(path).equals(before)).toBe(true);
    expect(statSync(path).mtimeMs).toBe(mtime);
  });

  it("never creates a database that is not there", async () => {
    const dir = mkdtempSync(join(tmpdir(), "amble-state-compat-"));
    dirs.push(dir);
    expect(await readSavedStateFacts(join(dir, "paseo.db"))).toEqual({ state: "absent" });
    expect(statSync(dir).isDirectory()).toBe(true);
    expect(() => statSync(join(dir, "paseo.db"))).toThrow();
  });

  it("reports an unreadable file as unverified, never as a block", async () => {
    const dir = mkdtempSync(join(tmpdir(), "amble-state-compat-"));
    dirs.push(dir);
    const path = join(dir, "paseo.db");
    writeFileSync(path, "not a database at all, just text".repeat(20));
    const facts = await readSavedStateFacts(path);
    expect(facts.state).toBe("unreadable");
    const report = assessStateCompatibility(facts, { stores: { timeline: 1 } });
    expect(report).toMatchObject({ status: "unverified", compatible: true });
  });

  it("blocks only a target that is older than what the saved data allows", async () => {
    const facts = await readSavedStateFacts(
      database([
        ["timeline", 4, 3],
        ["queue", 2, 1],
      ]),
    );
    expect(assessStateCompatibility(facts, { stores: { timeline: 4, queue: 2 } }).status).toBe(
      "compatible",
    );
    const older = assessStateCompatibility(facts, { stores: { timeline: 2, queue: 2 } });
    expect(older).toMatchObject({
      status: "incompatible_downgrade",
      compatible: false,
      blocking: [{ module: "timeline", needs: 3, targetKnows: 2 }],
    });
    // A store the target has never heard of is ignored, as the daemon ignores it.
    expect(assessStateCompatibility(facts, { stores: { timeline: 4 } }).status).toBe("compatible");
  });

  it("is unverified, and allowed, when the update declares nothing", async () => {
    const facts = await readSavedStateFacts(database([["timeline", 4, 3]]));
    expect(assessStateCompatibility(facts, undefined)).toMatchObject({
      status: "unverified",
      compatible: true,
    });
  });

  it("parses a declared release strictly", () => {
    expect(parseStateRelease({ version: "0.2.8", stores: { timeline: 4 } })).toEqual({
      version: "0.2.8",
      stores: { timeline: 4 },
    });
    expect(parseStateRelease({ stores: { timeline: "4" } })).toBeUndefined();
    expect(parseStateRelease({ stores: [4] })).toBeUndefined();
    expect(parseStateRelease("nope")).toBeUndefined();
  });
});
