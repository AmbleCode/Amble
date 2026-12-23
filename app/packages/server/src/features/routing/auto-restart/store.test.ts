import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { AutoRestartStore } from "./store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const NOW = Date.UTC(2026, 11, 4, 18, 0, 0);
let home: string;
const file = () => path.join(home, "auto-restart.json");
const read = () => JSON.parse(readFileSync(file(), "utf8"));

beforeEach(() => {
  home = createTempDirSync("amble-auto-restart-store-", { cleanup: "manual" });
});
afterEach(() => {
  removeTempDirSync(home);
});

test("a chat waiting on its own account is remembered across a restart", () => {
  const store = new AutoRestartStore(home, () => NOW);
  store.set("chat", {
    attempts: 2,
    pending: { scheduleId: "s1", providerId: "claude", source: "same-account" },
  });
  expect(read()).toMatchObject({ schemaVersion: 2 });
  expect(new AutoRestartStore(home, () => NOW).get("chat")).toEqual({
    attempts: 2,
    pending: { scheduleId: "s1", providerId: "claude", source: "same-account" },
  });
});

test("a file from the previous version is read, and kept aside before it is rewritten", () => {
  const previous = {
    schemaVersion: 1,
    chats: [
      {
        agentId: "chat",
        attempts: 1,
        pending: { scheduleId: "s1", providerId: "p0", source: "routing" },
      },
    ],
  };
  writeFileSync(file(), JSON.stringify(previous));
  const store = new AutoRestartStore(home, () => NOW);
  expect(store.get("chat")).toEqual({
    attempts: 1,
    pending: { scheduleId: "s1", providerId: "p0", source: "routing" },
  });

  store.set("other", { attempts: 1 });
  expect(read()).toMatchObject({ schemaVersion: 2 });
  const kept = readdirSync(home).filter((name) => name.startsWith("auto-restart.json.v1-"));
  expect(kept).toHaveLength(1);
  expect(JSON.parse(readFileSync(path.join(home, kept[0]!), "utf8"))).toEqual(previous);

  // Only once: the file is now the current version.
  new AutoRestartStore(home, () => NOW + 1).set("third", { attempts: 1 });
  expect(readdirSync(home).filter((name) => name.includes(".v1-"))).toHaveLength(1);
});

test("a file from a newer version is left untouched", () => {
  const newer = JSON.stringify({ schemaVersion: 3, chats: [], extra: true });
  writeFileSync(file(), newer);
  const store = new AutoRestartStore(home, () => NOW);
  store.set("chat", { attempts: 1 });
  expect(readFileSync(file(), "utf8")).toBe(newer);
});

test("a damaged file is copied aside, never emptied in place", () => {
  writeFileSync(file(), "{ not json");
  const store = new AutoRestartStore(home, () => NOW);
  expect(store.pendingChats()).toEqual([]);
  expect(readdirSync(home).some((name) => name.startsWith("auto-restart.json.damaged-"))).toBe(
    true,
  );
});
