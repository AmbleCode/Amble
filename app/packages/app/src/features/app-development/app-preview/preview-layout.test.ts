import { describe, expect, it } from "vitest";
import { detectPreviewLayout, hasNativeAppDependencies } from "./preview-layout";

describe("detectPreviewLayout", () => {
  it("shows both when the project offers a script and a native app", () => {
    expect(detectPreviewLayout({ hasScript: true, hasNative: true })).toBe("both");
  });

  it("shows the only way the project has", () => {
    expect(detectPreviewLayout({ hasScript: true, hasNative: false })).toBe("script");
    expect(detectPreviewLayout({ hasScript: false, hasNative: true })).toBe("native");
    expect(detectPreviewLayout({ hasScript: false, hasNative: false })).toBe("script");
  });
});

describe("hasNativeAppDependencies", () => {
  it("accepts a declared expo or react-native dependency", () => {
    expect(hasNativeAppDependencies('{"dependencies":{"expo":"~52.0.0"}}')).toBe(true);
    expect(hasNativeAppDependencies('{"devDependencies":{"react-native":"0.76.0"}}')).toBe(true);
    expect(
      hasNativeAppDependencies(new TextEncoder().encode('{"dependencies":{"expo":"~52.0.0"}}')),
    ).toBe(true);
  });

  it("ignores a project that only offers a web app", () => {
    expect(hasNativeAppDependencies('{"dependencies":{"react":"18.0.0","vite":"5"}}')).toBe(false);
    expect(hasNativeAppDependencies('{"dependencies":{"expo-router":"5.0.0"}}')).toBe(false);
  });

  it("reads a malformed or empty manifest as no native app", () => {
    expect(hasNativeAppDependencies("not json")).toBe(false);
    expect(hasNativeAppDependencies("[]")).toBe(false);
    expect(hasNativeAppDependencies("{}")).toBe(false);
  });
});
