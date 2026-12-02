import { describe, expect, it } from "vitest";
import {
  parsePreviewLayout,
  parseUnifiedPreviewMode,
  readUnifiedPreviewState,
  withAutoStarted,
  withNativeSelected,
  withUnifiedPreviewLayout,
  withUnifiedPreviewNativeId,
  withUnifiedPreviewScriptBrowserId,
} from "./unified-preview-state";

describe("unified preview saved state", () => {
  it("accepts only valid layouts and legacy single modes", () => {
    for (const layout of ["script", "native", "both"])
      expect(parsePreviewLayout(layout)).toBe(layout);
    expect(parseUnifiedPreviewMode("script")).toBe("script");
    expect(parseUnifiedPreviewMode("native")).toBe("native");
    expect(parseUnifiedPreviewMode("both")).toBeNull();
    for (const value of ["Native", "", null, undefined, 3, {}])
      expect(parsePreviewLayout(value)).toBeNull();
  });
  it("leaves an old empty tab available for detection and either owner's fallback", () => {
    expect(readUnifiedPreviewState(undefined)).toEqual({
      layout: null,
      nativeSelected: false,
      autoStarted: {},
    });
    expect(readUnifiedPreviewState({ nativeLabel: "iPhone SE" }).layout).toBeNull();
  });
  it("migrates previewMode without writing a detected layout", () => {
    expect(readUnifiedPreviewState({ previewMode: "native" }).layout).toBe("native");
    expect(readUnifiedPreviewState({ previewMode: "script" }).layout).toBe("script");
    expect(readUnifiedPreviewState({ previewMode: "web" }).layout).toBeNull();
    expect(readUnifiedPreviewState({ previewLayout: "both", previewMode: "native" }).layout).toBe(
      "both",
    );
  });
  it("keeps both identities, selection and consumed starts across restore", () => {
    let stored = withUnifiedPreviewScriptBrowserId(
      { serviceUrl: "http://localhost:5173" },
      "guest-1",
    );
    stored = withUnifiedPreviewNativeId(stored, "preview-1");
    stored = withUnifiedPreviewLayout(stored, "both");
    stored = withAutoStarted(withAutoStarted(stored, "script"), "native");
    expect(readUnifiedPreviewState(stored)).toEqual({
      layout: "both",
      nativeSelected: true,
      nativePreviewId: "preview-1",
      scriptBrowserId: "guest-1",
      autoStarted: { script: true, native: true },
    });
  });
  it("retains legacy native ownership independently of the layout", () => {
    expect(readUnifiedPreviewState(withNativeSelected(undefined, true)).nativeSelected).toBe(true);
    expect(readUnifiedPreviewState({ nativePreviewId: "preview-2" }).nativeSelected).toBe(true);
  });
  it("ignores blank identities and malformed flags", () => {
    expect(readUnifiedPreviewState({ scriptBrowserId: "", nativePreviewId: "  " })).toMatchObject({
      nativeSelected: false,
    });
    expect(readUnifiedPreviewState({ autoStarted: [true] }).autoStarted).toEqual({});
    expect(
      readUnifiedPreviewState({ autoStarted: { script: "true", native: false } }).autoStarted,
    ).toEqual({});
    expect(
      readUnifiedPreviewState({ autoStarted: { script: true, native: 1 } }).autoStarted,
    ).toEqual({ script: true });
  });
  it("preserves unrelated state when recording a choice or consuming one side", () => {
    const state = { ambleView: "studio", awaitingStart: true, idleStopped: true };
    const chosen = withUnifiedPreviewLayout(state, "native");
    expect(chosen).toEqual({ ...state, previewLayout: "native" });
    const consumed = withAutoStarted(chosen, "script");
    expect(consumed).toEqual({ ...chosen, autoStarted: { script: true } });
    expect(withAutoStarted(consumed, "script")).toBe(consumed);
    expect(withAutoStarted(consumed, "native")).toEqual({
      ...chosen,
      autoStarted: { script: true, native: true },
    });
  });
  it("replaces a choice without accumulating identities", () => {
    const first = withUnifiedPreviewNativeId(withUnifiedPreviewLayout(undefined, "native"), "one");
    const second = withUnifiedPreviewNativeId(withUnifiedPreviewLayout(first, "script"), "two");
    expect(readUnifiedPreviewState(second)).toMatchObject({
      layout: "script",
      nativePreviewId: "two",
      nativeSelected: true,
    });
  });
});
