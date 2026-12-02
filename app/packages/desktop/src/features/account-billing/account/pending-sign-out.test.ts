import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { createPendingSignOutStore } from "./pending-sign-out.js";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function directory() {
  const root = mkdtempSync(path.join(tmpdir(), "amble-pending-sign-out-"));
  roots.push(root);
  return root;
}

test("an undelivered sign-out is remembered across restarts until cleared", () => {
  const root = directory();
  const store = createPendingSignOutStore(root);
  expect(store.pending()).toBe(false);
  store.set();
  expect(createPendingSignOutStore(root).pending()).toBe(true);
  store.clear();
  store.clear();
  expect(createPendingSignOutStore(root).pending()).toBe(false);
});

test("a flag that cannot be written still holds for this run", () => {
  const blocked = path.join(directory(), "file");
  writeFileSync(blocked, "");
  const store = createPendingSignOutStore(blocked);
  store.set();
  expect(store.pending()).toBe(true);
  store.clear();
  expect(store.pending()).toBe(false);
});
