import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { writeStoreCredential } from "./credential-files.js";

const mutation = vi.hoisted(() => ({ store: "", external: "", inserted: false }));
vi.mock("node:child_process", () => ({ execFileSync: vi.fn(() => Buffer.alloc(0)) }));
vi.mock("node:fs", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs")>();
  return {
    ...real,
    closeSync: (fd: number) => {
      real.closeSync(fd);
      if (mutation.inserted || !mutation.store || !real.existsSync(mutation.store)) return;
      const stage = real
        .readdirSync(mutation.store)
        .find((name) => name.startsWith(".credential-"));
      if (!stage) return;
      const temporary = path.join(mutation.store, stage);
      real.renameSync(temporary, path.join(mutation.store, "held-original"));
      real.linkSync(mutation.external, temporary);
      mutation.inserted = true;
    },
  };
});
const temporaryRoot = realpathSync(tmpdir());
let root: string | undefined;
afterEach(() => {
  mutation.store = "";
  if (!root) return;
  if (
    path.dirname(root) !== temporaryRoot ||
    !path.basename(root).startsWith("amble-store-finalization-")
  )
    throw new Error("Unexpected temporary fixture path");
  rmSync(root, { recursive: true, force: true });
  root = undefined;
});

test("a staging pathname replaced after close cannot overwrite the credential or another file", () => {
  root = realpathSync(mkdtempSync(path.join(temporaryRoot, "amble-store-finalization-")));
  const project = path.join(root, "project");
  mutation.store = path.join(project, ".amble", "store");
  mutation.external = path.join(root, "untouched");
  mutation.inserted = false;
  mkdirSync(mutation.store, { recursive: true });
  writeFileSync(mutation.external, "external-unchanged");
  const destination = path.join(mutation.store, "match-password");
  writeFileSync(destination, "previous-credential");
  expect(() => writeStoreCredential(project, "match-password", "synthetic-secret")).toThrow(
    /could not safely save/,
  );
  expect(mutation.inserted).toBe(true);
  expect(readFileSync(destination, "utf8")).toBe("previous-credential");
  expect(readFileSync(mutation.external, "utf8")).toBe("external-unchanged");
  expect(existsSync(path.join(mutation.store, "held-original"))).toBe(true);
});
