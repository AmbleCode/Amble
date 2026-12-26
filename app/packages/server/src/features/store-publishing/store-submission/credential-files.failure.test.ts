import {
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { writeStoreCredential } from "./credential-files.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const mocks = vi.hoisted(() => ({ exec: vi.fn() }));
vi.mock("node:child_process", async (original) => {
  const actual = await original<typeof import("node:child_process")>();
  mocks.exec.mockImplementation(actual.execFileSync);
  return { ...actual, execFileSync: mocks.exec };
});
const temporaryRoot = realpathSync(tmpdir());
let root: string | undefined;
afterEach(() => {
  if (!root) return;
  if (
    path.dirname(root) !== temporaryRoot ||
    !path.basename(root).startsWith("amble-store-acl-failure-")
  )
    throw new Error("Unexpected temporary fixture path");
  removeTempDirSync(root);
  root = undefined;
});

test.runIf(process.platform === "win32")(
  "ACL failure happens before credential bytes and does not leak native stderr",
  () => {
    root = realpathSync(createTempDirSync("amble-store-acl-failure-", { cleanup: "manual" }));
    const project = path.join(root, "project");
    const store = path.join(project, ".amble", "store");
    mkdirSync(project);
    let intercepted = false;
    mocks.exec.mockImplementation(() => {
      const stage =
        existsSync(store) && readdirSync(store).find((name) => name.startsWith(".credential-"));
      if (stage) {
        intercepted = true;
        expect(statSync(path.join(store, stage)).size).toBe(0);
        throw new Error(`native stderr: ${root} synthetic-secret`);
      }
      return Buffer.alloc(0);
    });
    let failure: unknown;
    try {
      writeStoreCredential(project, "match-password", "synthetic-secret");
    } catch (error) {
      failure = error;
    }
    expect(intercepted).toBe(true);
    expect(failure).toMatchObject({ code: "STORE_CREDENTIAL_STORAGE_UNSAFE" });
    expect(String(failure)).not.toContain("synthetic-secret");
    expect(String(failure)).not.toContain(root);
    expect(readdirSync(store)).toEqual([]);
  },
  15_000,
);

test.runIf(process.platform === "win32")(
  "a destination hard link inserted during ACL verification is denied before replacement",
  () => {
    root = realpathSync(createTempDirSync("amble-store-acl-failure-", { cleanup: "manual" }));
    const project = path.join(root, "project");
    const store = path.join(project, ".amble", "store");
    const external = path.join(root, "untouched");
    mkdirSync(project);
    writeFileSync(external, "unchanged");
    let inserted = false;
    mocks.exec.mockImplementation(() => {
      if (
        !inserted &&
        existsSync(store) &&
        readdirSync(store).some((name) => name.startsWith(".credential-"))
      ) {
        linkSync(external, path.join(store, "match-password"));
        inserted = true;
      }
      return Buffer.alloc(0);
    });
    expect(() => writeStoreCredential(project, "match-password", "synthetic-secret")).toThrow(
      /could not safely save/,
    );
    expect(inserted).toBe(true);
    expect(readFileSync(external, "utf8")).toBe("unchanged");
    expect(readdirSync(store)).toEqual(["match-password"]);
  },
  15_000,
);

test.runIf(process.platform === "win32")(
  "a parent junction inserted during ACL verification is denied before secret bytes",
  () => {
    root = realpathSync(createTempDirSync("amble-store-acl-failure-", { cleanup: "manual" }));
    const project = path.join(root, "project");
    const store = path.join(project, ".amble", "store");
    const held = path.join(root, "held-store");
    const outside = path.join(root, "outside");
    mkdirSync(project);
    mkdirSync(outside);
    let inserted = false;
    mocks.exec.mockImplementation(() => {
      if (!inserted && existsSync(store)) {
        renameSync(store, held);
        symlinkSync(outside, store, "junction");
        inserted = true;
      }
      return Buffer.alloc(0);
    });
    expect(() => writeStoreCredential(project, "match-password", "synthetic-secret")).toThrow(
      /could not safely save/,
    );
    expect(inserted).toBe(true);
    expect(readdirSync(outside)).toEqual([]);
    expect(readdirSync(held)).toEqual([]);
  },
  15_000,
);
