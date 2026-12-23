import { writeFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { getOrCreateHostAccountId } from "./host-id.js";
import { createTempDirSync } from "../../../test-utils/temp-dir.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

test("a stable UUID host id is created once and reused across restarts", () => {
  const home = createTempDirSync("amble-host-account-", { cleanup: "manual" });
  const first = getOrCreateHostAccountId(home);
  expect(first).toMatch(UUID);
  expect(readFileSync(path.join(home, "host-account-id"), "utf8").trim()).toBe(first);
  expect(getOrCreateHostAccountId(home)).toBe(first);
});

test("an invalid persisted id is replaced instead of trusted", () => {
  const home = createTempDirSync("amble-host-account-", { cleanup: "manual" });
  writeFileSync(path.join(home, "host-account-id"), "srv_not-a-uuid\n");
  const created = getOrCreateHostAccountId(home);
  expect(created).toMatch(UUID);
  expect(getOrCreateHostAccountId(home)).toBe(created);
});
