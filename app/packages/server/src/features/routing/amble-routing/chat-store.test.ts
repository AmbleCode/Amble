import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { RoutingChatStore } from "./chat-store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let home: string;
beforeEach(() => {
  home = createTempDirSync("amble-routing-chats-", { cleanup: "manual" });
});
afterEach(() => removeTempDirSync(home));
const file = () => path.join(home, "amble-routing-chats.json");

test("a chat is routed only after the host enrolls it, and the state survives a restart", () => {
  const store = new RoutingChatStore({ home });
  expect(store.has("a1")).toBe(false);
  store.set("a1", { entryId: "e1", services: ["codex", "claude", "codex"] });
  const reopened = new RoutingChatStore({ home });
  expect(reopened.has("a1")).toBe(true);
  expect(reopened.get("a1")).toEqual({
    currentEntryId: "e1",
    usedServices: new Set(["codex", "claude"]),
  });
  expect(reopened.leave("a1")).toBe(true);
  expect(new RoutingChatStore({ home }).has("a1")).toBe(false);
  expect(reopened.leave("a1")).toBe(false);
});

test("a damaged file is copied aside and a newer one is never written over", () => {
  writeFileSync(file(), "{x");
  const store = new RoutingChatStore({ home, now: () => 5 });
  expect(readFileSync(`${file()}.damaged-5`, "utf8")).toBe("{x");
  store.set("a1", { entryId: "e1", services: [] });
  expect(new RoutingChatStore({ home }).has("a1")).toBe(true);

  const newer = JSON.stringify({ schemaVersion: 4, chats: [] });
  writeFileSync(file(), newer);
  const keeping = new RoutingChatStore({ home });
  keeping.set("a2", { entryId: "e1", services: [] });
  expect(keeping.has("a2")).toBe(true);
  expect(readFileSync(file(), "utf8")).toBe(newer);
});
