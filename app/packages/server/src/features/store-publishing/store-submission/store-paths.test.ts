import { expect, test } from "vitest";
import { findStoreFile, STORE_GIT_EXCLUDES } from "./store-paths.js";

function environment(existing: string[]) {
  return {
    exists: (file: string) => existing.includes(file),
    join: (...parts: string[]) => parts.join("/"),
  };
}

test("finds a credential under .amble/store", () => {
  const env = environment(["/proj/.amble/store/asc-api-key.json"]);
  expect(findStoreFile(env, "/proj", "asc-api-key.json")).toBe(
    "/proj/.amble/store/asc-api-key.json",
  );
});

test("falls back to a credential saved under .lyre/store by an earlier build", () => {
  const env = environment(["/proj/.lyre/store/asc-api-key.json"]);
  expect(findStoreFile(env, "/proj", "asc-api-key.json")).toBe(
    "/proj/.lyre/store/asc-api-key.json",
  );
});

test("prefers .amble/store when both copies exist", () => {
  const env = environment([
    "/proj/.lyre/store/asc-api-key.json",
    "/proj/.amble/store/asc-api-key.json",
  ]);
  expect(findStoreFile(env, "/proj", "asc-api-key.json")).toBe(
    "/proj/.amble/store/asc-api-key.json",
  );
});

test("returns null when no credential exists", () => {
  expect(findStoreFile(environment([]), "/proj", "asc-api-key.json")).toBeNull();
});

test("git excludes cover both folders so credentials are never staged", () => {
  expect(STORE_GIT_EXCLUDES).toEqual([":(exclude).amble", ":(exclude).lyre"]);
});
