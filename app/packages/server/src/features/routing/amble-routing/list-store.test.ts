import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { RoutingListError, RoutingListStore } from "./list-store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let home: string;
beforeEach(() => {
  home = createTempDirSync("amble-routing-list-", { cleanup: "manual" });
});
afterEach(() => removeTempDirSync(home));

const entries = [
  { id: "a", providerId: "cli-account-1", modelId: "gpt-5", label: "GPT" },
  { id: "b", providerId: "direct-key-2", enabled: false },
  { id: "c", providerId: "direct-key-3", separateAccount: true },
];

test("a list that was never saved is empty and returns to the top by default", () => {
  const list = new RoutingListStore({ home }).get();
  expect(list).toMatchObject({ entries: [], returnToTopWhenReset: true });
});

test("saved order, options and the true default survive a restart", () => {
  const store = new RoutingListStore({ home });
  const saved = store.save({ entries, allowedServices: ["connections:claude"] });
  const reopened = new RoutingListStore({ home }).get();
  expect(reopened).toEqual(saved);
  expect(reopened.entries.map((entry) => entry.id)).toEqual(["a", "b", "c"]);
  expect(reopened.returnToTopWhenReset).toBe(true);
  expect(reopened.allowedServices).toEqual(["connections:claude"]);
  expect(reopened.entries[1].enabled).toBe(false);
  expect(reopened.entries[2].separateAccount).toBe(true);
});

test("an entry's starting mode survives a restart and clears when removed", () => {
  const store = new RoutingListStore({ home });
  store.save({ entries: [{ id: "a", providerId: "claude", defaultModeId: "bypassPermissions" }] });
  expect(new RoutingListStore({ home }).get().entries[0].defaultModeId).toBe("bypassPermissions");
  store.save({ entries: [{ id: "a", providerId: "claude" }] });
  expect(new RoutingListStore({ home }).get().entries[0]).not.toHaveProperty("defaultModeId");
});

test("returnToTopWhenReset false is kept, and the revision changes with the list", () => {
  const store = new RoutingListStore({ home });
  const first = store.save({ entries, returnToTopWhenReset: true });
  const second = store.save({ entries, returnToTopWhenReset: false });
  expect(second.returnToTopWhenReset).toBe(false);
  expect(second.revision).not.toBe(first.revision);
  expect(new RoutingListStore({ home }).get().returnToTopWhenReset).toBe(false);
});

test("invalid lists are refused and the saved list is untouched", () => {
  const store = new RoutingListStore({ home });
  const good = store.save({ entries });
  for (const bad of [
    { entries: [entries[0], entries[0]] },
    { entries: Array.from({ length: 51 }, (_, index) => ({ id: `e${index}`, providerId: "p" })) },
    { entries: [{ id: "", providerId: "p" }] },
    { entries: "nope" },
  ]) {
    expect(() => store.save(bad)).toThrow(RoutingListError);
  }
  expect(store.get()).toEqual(good);
});

test("a stale expected revision is a conflict", () => {
  const store = new RoutingListStore({ home });
  const first = store.save({ entries });
  store.save({ entries: [entries[0]] });
  expect(() => store.save({ entries }, first.revision)).toThrow(
    expect.objectContaining({ code: "AMBLE_ROUTING_REVISION_CONFLICT" }),
  );
});

test("unknown fields from a newer client are ignored and writes leave no temporary file", () => {
  const store = new RoutingListStore({ home });
  store.save({
    entries: [{ id: "a", providerId: "p", futureField: { x: 1 } }],
    futureList: true,
  });
  const onDisk = JSON.parse(readFileSync(path.join(home, "amble-routing-list.json"), "utf8"));
  expect(JSON.stringify(onDisk)).not.toContain("futureField");
  expect(readdirSync(home).filter((name) => name.endsWith(".tmp"))).toEqual([]);
});

test("the file holds connection ids and never credentials", () => {
  new RoutingListStore({ home }).save({ entries });
  const text = readFileSync(path.join(home, "amble-routing-list.json"), "utf8");
  expect(text).not.toMatch(/sk-|apiKey|token|secret/i);
});

const file = () => path.join(home, "amble-routing-list.json");

test("a damaged list never stops startup: it is copied aside, routing starts empty with a diagnostic", () => {
  writeFileSync(file(), "{broken");
  const store = new RoutingListStore({ home, now: () => 1234 });
  expect(store.get().entries).toEqual([]);
  expect(store.diagnostic()).toMatchObject({ code: "AMBLE_ROUTING_LIST_QUARANTINED" });
  expect(store.diagnostic()?.message).toContain("amble-routing-list.json.damaged-1234");
  // The user's bytes are kept, never deleted.
  expect(readFileSync(`${file()}.damaged-1234`, "utf8")).toBe("{broken");
  // A save repairs the list and clears the notice; the copy stays.
  store.save({ entries });
  expect(store.diagnostic()).toBeNull();
  expect(new RoutingListStore({ home }).get().entries).toHaveLength(3);
  expect(readFileSync(`${file()}.damaged-1234`, "utf8")).toBe("{broken");
});

test("a list with the right version but the wrong shape is treated as damaged", () => {
  writeFileSync(file(), JSON.stringify({ schemaVersion: 1, list: { entries: "nope" } }));
  const store = new RoutingListStore({ home, now: () => 1 });
  expect(store.get().entries).toEqual([]);
  expect(store.diagnostic()?.code).toBe("AMBLE_ROUTING_LIST_QUARANTINED");
});

test("a list written by a newer version is kept exactly as it is and cannot be saved over", () => {
  const newer = JSON.stringify({ schemaVersion: 2, list: { entries: [], future: { a: 1 } } });
  writeFileSync(file(), newer);
  const store = new RoutingListStore({ home });
  expect(store.diagnostic()).toMatchObject({ code: "AMBLE_ROUTING_LIST_NEWER_SCHEMA" });
  expect(store.get().entries).toEqual([]);
  expect(() => store.save({ entries })).toThrow(
    expect.objectContaining({ code: "AMBLE_ROUTING_READ_ONLY" }),
  );
  expect(readFileSync(file(), "utf8")).toBe(newer);
  expect(readdirSync(home).filter((name) => name.includes("damaged"))).toEqual([]);
});

test("opening the store can never throw, whatever the file holds", () => {
  for (const content of ["", "null", "[]", "42", '{"schemaVersion":"x"}', "\u0000\u0000"]) {
    writeFileSync(file(), content);
    expect(() => new RoutingListStore({ home, now: () => 7 })).not.toThrow();
  }
});
