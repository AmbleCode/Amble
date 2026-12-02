import { describe, expect, test, vi } from "vitest";
import { createScriptDefinitionSource } from "./definitions.js";

describe("background script definitions", () => {
  test("shares reads until the bounded age, while explicit reads replace the value", () => {
    let now = 0;
    const source = createScriptDefinitionSource(() => now);
    const config = { scripts: { app: { command: "node old.js" } } };
    const load = vi.fn(() => config);
    expect(source.read("project", false, load)).toBe(config);
    now = 499;
    source.read("project", false, load);
    expect(load).toHaveBeenCalledTimes(1);
    now = 500;
    source.read("project", false, load);
    expect(load).toHaveBeenCalledTimes(2);
    const edited = { scripts: { app: { command: "node edited.js" } } };
    expect(source.read("project", true, () => edited)).toBe(edited);
    expect(source.read("project", false, load)).toBe(edited);
    source.invalidate();
    expect(source.read("project", false, load)).toBe(config);
    expect(load).toHaveBeenCalledTimes(3);
  });

  test("keeps projects separate and bounds retained entries", () => {
    const source = createScriptDefinitionSource();
    const first = vi.fn(() => null);
    source.read("project-0", false, first);
    for (let i = 1; i <= 64; i++) source.read(`project-${i}`, false, () => null);
    source.read("project-0", false, first);
    expect(first).toHaveBeenCalledTimes(2);
    const untouched = vi.fn(() => null);
    source.read("project-64", false, untouched);
    expect(untouched).not.toHaveBeenCalled();
  });

  test("bounds retained definition bytes without limiting a fresh read", () => {
    const source = createScriptDefinitionSource();
    const large = { scripts: { app: { command: "x".repeat(256 * 1024) } } };
    const load = vi.fn(() => large);
    expect(source.read("large", false, load)).toBe(large);
    source.read("large", false, load);
    expect(load).toHaveBeenCalledTimes(2);
    const medium = { scripts: { app: { command: "x".repeat(240 * 1024) } } };
    const first = vi.fn(() => medium);
    source.read("first", false, first);
    for (let i = 0; i < 8; i++) source.read(`medium-${i}`, false, () => medium);
    source.read("first", false, first);
    expect(first).toHaveBeenCalledTimes(2);
  });

  test("a failed explicit refresh cannot resurrect an older successful definition", () => {
    const source = createScriptDefinitionSource();
    source.read("project", false, () => ({ scripts: { app: { command: "old" } } }));
    const denied = () => {
      throw new Error("read denied");
    };
    expect(() => source.read("project", true, denied)).toThrow("read denied");
    const fresh = vi.fn(() => null);
    expect(source.read("project", false, fresh)).toBeNull();
    expect(fresh).toHaveBeenCalledTimes(1);
  });
});
