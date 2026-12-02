import { expect, test } from "vitest";
import { createOpeningAgentDiscovery, openWithToolDiscovery } from "./opening-discovery.js";

test("lets an opening Antigravity agent discover tools, and only until it has opened", async () => {
  const discovery = createOpeningAgentDiscovery();
  await openWithToolDiscovery(
    "antigravity",
    () => discovery.open("mine"),
    async () => {
      expect(discovery.isOpening("mine")).toBe(true);
      expect(discovery.isOpening("other")).toBe(false);
      for (const method of ["server/discover", "initialize", "tools/list"])
        expect(discovery.refuses("mine", { method })).toBe(false);
      expect(discovery.refuses("mine", { method: "tools/call" })).toBe(true);
      expect(discovery.refuses("mine", [{ method: "tools/list" }])).toBe(true);
      expect(discovery.refuses("other", { method: "tools/list" })).toBe(true);
    },
  );
  expect(discovery.isOpening("mine")).toBe(false);
  expect(discovery.refuses("mine", { method: "tools/list" })).toBe(true);
});

test("closes the window when the open fails", async () => {
  const discovery = createOpeningAgentDiscovery();
  const failed = openWithToolDiscovery(
    "antigravity",
    () => discovery.open("mine"),
    async () => {
      throw new Error("no session");
    },
  );
  await expect(failed).rejects.toThrow("no session");
  expect(discovery.isOpening("mine")).toBe(false);
});

test("opens no window for another provider", async () => {
  const discovery = createOpeningAgentDiscovery();
  await openWithToolDiscovery(
    "claude",
    () => discovery.open("mine"),
    async () => expect(discovery.isOpening("mine")).toBe(false),
  );
});
