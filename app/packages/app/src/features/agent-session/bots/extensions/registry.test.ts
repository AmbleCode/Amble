import { describe, expect, it, vi } from "vitest";
import type { ChordsQuickAction } from "@amble/plugin/client/chords";
import { ChordsContributionRegistry, validateChordsTokens } from "./registry";
import { createChordsClientBridge } from "./bridge";

const owner = { serverId: "computer", pluginId: "example" };
const action = (id: string, order = 0): ChordsQuickAction => ({
  kind: "quick-action",
  id,
  order,
  label: id,
  icon: "List",
  promptDraft: "Unsent draft",
});

describe("Bots contribution registry", () => {
  it("orders by explicit order, plugin and id independently of registration order", () => {
    const registry = new ChordsContributionRegistry();
    registry.register({ ...owner, pluginId: "zebra" }, action("last"));
    registry.register(owner, action("second"));
    registry.register(owner, action("first", -1));
    registry.register(owner, action("alpha"));
    expect(registry.getSnapshot().map((e) => e.contribution.id)).toEqual([
      "first",
      "alpha",
      "second",
      "last",
    ]);
  });
  it("rejects same-kind id collisions without disturbing the existing entry", () => {
    const registry = new ChordsContributionRegistry();
    registry.register(owner, action("same"));
    expect(() => registry.register(owner, action("same"))).toThrow("CHORDS_EXTENSION_COLLISION");
    registry.register({ ...owner, pluginId: "another" }, action("same"));
    registry.register({ ...owner, serverId: "another-computer" }, action("same"));
    expect(registry.getSnapshot()).toHaveLength(3);
  });
  it("freezes metadata, notifies removal once, and permits reuse after cleanup", () => {
    const registry = new ChordsContributionRegistry();
    const changes = vi.fn();
    const unsubscribe = registry.subscribe(changes);
    const draft = action("one");
    const remove = registry.register(owner, draft);
    const entry = registry.getSnapshot()[0];
    expect(entry.contribution).not.toBe(draft);
    expect(Object.isFrozen(entry.contribution)).toBe(true);
    remove();
    remove();
    expect(entry.signal.aborted).toBe(true);
    expect(registry.getSnapshot()).toEqual([]);
    expect(changes).toHaveBeenCalledTimes(2);
    unsubscribe();
    registry.register(owner, action("one"));
    remove();
    expect(registry.getSnapshot()).toHaveLength(1);
    expect(changes).toHaveBeenCalledTimes(2);
  });
  it("binds registration to an installation and cleans up even omitted plugin removals", () => {
    const registry = new ChordsContributionRegistry();
    const bridge = createChordsClientBridge(owner, registry);
    bridge.registerChordsContribution(action("one"));
    bridge.registerChordsContribution(action("two"));
    bridge.dispose();
    bridge.dispose();
    expect(registry.getSnapshot()).toEqual([]);
    expect(() => bridge.registerChordsContribution(action("late"))).toThrow(
      "CHORDS_EXTENSION_STOPPED",
    );
  });
  it("releases immediately on installation abort and refuses late registrations", () => {
    const registry = new ChordsContributionRegistry();
    const lifetime = new AbortController();
    const bridge = createChordsClientBridge(owner, registry, lifetime.signal);
    bridge.registerChordsContribution(action("one"));
    lifetime.abort();
    expect(registry.getSnapshot()).toEqual([]);
    expect(() => bridge.registerChordsContribution(action("late"))).toThrow(
      "CHORDS_EXTENSION_STOPPED",
    );
  });
  it("isolates throwing callbacks and diagnostic observers; healthy entries still run", async () => {
    const registry = new ChordsContributionRegistry(() => {
      throw new Error("observer");
    });
    registry.register(owner, action("bad"));
    registry.register(owner, action("good"));
    const [bad, good] = registry.getSnapshot();
    expect(
      await registry.run(bad, () => {
        throw new Error("private page text");
      }),
    ).toBeNull();
    expect(bad.signal.aborted).toBe(true);
    expect(await registry.run(good, () => "ok")).toEqual({ value: "ok" });
    const retry = vi.fn();
    await registry.run(bad, retry);
    expect(retry).not.toHaveBeenCalled();
    expect(registry.getSnapshot()).toEqual([good]);
  });
  it("ignores async results after unload and catches rejected async conversions", async () => {
    const report = vi.fn();
    const registry = new ChordsContributionRegistry(report);
    const remove = registry.register(owner, action("one"));
    const entry = registry.getSnapshot()[0];
    let finish!: (value: string) => void;
    const pending = registry.run(
      entry,
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );
    remove();
    finish("late");
    expect(await pending).toBeNull();
    registry.register(owner, action("two"));
    expect(
      await registry.run(registry.getSnapshot()[0], () => Promise.reject(new Error("secret"))),
    ).toBeNull();
    expect(report).toHaveBeenCalledWith("CHORDS_EXTENSION_FAILED", owner);
  });
  it.each([
    { ...action("bad"), icon: "CustomIcon" },
    { ...action("bad"), order: NaN },
    { ...action("bad"), promptDraft: "" },
    {
      kind: "export-format",
      id: "bad",
      label: "Export",
      icon: "Download",
      extension: "../txt",
      mimeType: "text/plain",
      convert: () => "",
    },
    {
      kind: "panel",
      id: "bad",
      label: "Panel",
      icon: "Info",
      location: "other",
      Component: () => null,
    },
  ])("rejects malformed registration %#", (value) => {
    const registry = new ChordsContributionRegistry();
    expect(() => registry.register(owner, value as ChordsQuickAction)).toThrow(
      "CHORDS_EXTENSION_INVALID",
    );
    expect(registry.getSnapshot()).toEqual([]);
  });
  it("limits theme overrides to existing color and radius tokens", () => {
    expect(validateChordsTokens({ background: "#123456", "borderRadius.md": 8 })).toEqual({
      background: "#123456",
      "borderRadius.md": 8,
    });
    for (const tokens of [
      { fontFamily: "serif" },
      { background: "url(https://example.org)" },
      { "borderRadius.md": -1 },
      { "borderRadius.md": Infinity },
    ]) {
      expect(() => validateChordsTokens(tokens as never)).toThrow("CHORDS_EXTENSION_INVALID");
    }
  });
});
