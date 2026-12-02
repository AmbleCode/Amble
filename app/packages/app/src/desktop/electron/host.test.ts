import { afterEach, describe, expect, it, vi } from "vitest";
import { getElectronHost } from "./host";

afterEach(() => vi.unstubAllGlobals());

describe("Electron bridge identity", () => {
  it("prefers the canonical bridge when both names exist", () => {
    const canonical = { platform: "win32" };
    vi.stubGlobal("window", { ambleDesktop: canonical, paseoDesktop: { platform: "darwin" } });
    expect(getElectronHost()).toBe(canonical);
  });

  it("accepts a previously installed preload with only the legacy bridge", () => {
    const legacy = { platform: "darwin" };
    vi.stubGlobal("window", { paseoDesktop: legacy });
    expect(getElectronHost()).toBe(legacy);
  });

  it("accepts a canonical-only preload", () => {
    const canonical = { platform: "linux" };
    vi.stubGlobal("window", { ambleDesktop: canonical });
    expect(getElectronHost()).toBe(canonical);
  });

  it("returns null without an Electron bridge", () => {
    vi.stubGlobal("window", {});
    expect(getElectronHost()).toBeNull();
    vi.stubGlobal("window", undefined);
    expect(getElectronHost()).toBeNull();
  });
});
