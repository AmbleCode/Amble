import { describe, expect, it } from "vitest";
import {
  collectPreviewTabResources,
  readStoredNativePreviewId,
  readStoredScriptBrowserId,
} from "./unified-preview-resources";

describe("collectPreviewTabResources", () => {
  it("reads the studio guest from the tab target", () => {
    expect(
      collectPreviewTabResources({
        target: { kind: "browser", browserId: "guest-1" },
        state: { ambleView: "studio" },
      }),
    ).toEqual({ browserGuestIds: ["guest-1"], nativePreviewIds: [], ownsNative: false });
  });

  it("adds the native identity a studio screen allocated", () => {
    expect(
      collectPreviewTabResources({
        target: { kind: "browser", browserId: "guest-1" },
        state: { previewMode: "native", nativePreviewId: "preview-1", nativeSelected: true },
      }),
    ).toEqual({ browserGuestIds: ["guest-1"], nativePreviewIds: ["preview-1"], ownsNative: true });
  });

  it("adds the script guest a native screen allocated", () => {
    expect(
      collectPreviewTabResources({
        target: { kind: "native_preview", previewId: "screen-1" },
        state: { previewMode: "script", scriptBrowserId: "guest-2" },
      }),
    ).toEqual({ browserGuestIds: ["guest-2"], nativePreviewIds: ["screen-1"], ownsNative: true });
  });

  it("does not report the same guest twice", () => {
    expect(
      collectPreviewTabResources({
        target: { kind: "browser", browserId: "guest-1" },
        state: { scriptBrowserId: "guest-1" },
      }).browserGuestIds,
    ).toEqual(["guest-1"]);
  });

  it("ignores other tab kinds", () => {
    expect(
      collectPreviewTabResources({
        target: { kind: "terminal", terminalId: "t1" },
        state: { scriptBrowserId: "guest-3" },
      }),
    ).toEqual({ browserGuestIds: ["guest-3"], nativePreviewIds: [], ownsNative: false });
  });

  it("reports ownership for a legacy native tab that has no stored identity", () => {
    expect(
      collectPreviewTabResources({
        target: { kind: "native_preview", previewId: "screen-1" },
        state: { previewMode: "native" },
      }).ownsNative,
    ).toBe(true);
  });

  it("keeps ownership for a screen whose native side has no host identity", () => {
    expect(
      collectPreviewTabResources({
        target: { kind: "browser", browserId: "guest-1" },
        state: { previewMode: "script", nativeSelected: true },
      }).ownsNative,
    ).toBe(true);
  });
});

describe("stored preview identities", () => {
  it("reads only what the state itself holds", () => {
    expect(readStoredNativePreviewId({ nativePreviewId: "preview-1" })).toBe("preview-1");
    expect(readStoredNativePreviewId(undefined)).toBeUndefined();
    expect(readStoredScriptBrowserId({ scriptBrowserId: "guest-1" })).toBe("guest-1");
    expect(readStoredScriptBrowserId({ scriptBrowserId: "" })).toBeUndefined();
  });
});
