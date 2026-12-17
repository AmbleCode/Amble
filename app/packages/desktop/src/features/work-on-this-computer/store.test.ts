import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WorkOnThisComputerStore } from "./store";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function tempStore() {
  const root = await mkdtemp(path.join(tmpdir(), "amble-work-store-"));
  roots.push(root);
  const file = path.join(root, "work.json");
  return { store: new WorkOnThisComputerStore(file), file };
}

describe("work-on-this-computer store", () => {
  it("starts off with no saved classes and a stable computer id", async () => {
    const { store } = await tempStore();
    expect(store.get("host-a")).toMatchObject({
      enabled: false,
      classes: { read: false, change: false, command: false },
    });
    const id = store.computerId;
    store.setEnabled("host-a", "A", false);
    expect(store.computerId).toBe(id);
  });

  it("persists the switch, label and classes across restarts; switch off clears classes", async () => {
    const { store, file } = await tempStore();
    store.setEnabled("host-a", "Mac mini", true);
    store.setClass("host-a", "read", true);
    store.setClass("host-a", "command", true);
    const reopened = new WorkOnThisComputerStore(file);
    expect(reopened.get("host-a")).toMatchObject({
      label: "Mac mini",
      enabled: true,
      classes: { read: true, change: false, command: true },
    });
    expect(reopened.get("host-b")).toMatchObject({ enabled: false });
    reopened.setEnabled("host-a", "Mac mini", false);
    expect(reopened.get("host-a").classes).toEqual({ read: false, change: false, command: false });
    const again = new WorkOnThisComputerStore(file);
    expect(again.get("host-a").enabled).toBe(false);
    expect(again.get("host-a").classes.read).toBe(false);
    again.setEnabled("host-a", "Mac mini", true);
    expect(again.get("host-a").classes).toEqual({ read: false, change: false, command: false });
  });

  it("keeps one computer's classes apart from another and forgets on unpair", async () => {
    const { store } = await tempStore();
    store.setEnabled("host-a", "A", true);
    store.setClass("host-a", "read", true);
    expect(store.get("host-b").classes.read).toBe(false);
    expect(store.forget("host-a")).toBe(true);
    expect(store.get("host-a").enabled).toBe(false);
    expect(store.forget("host-a")).toBe(false);
  });
});
