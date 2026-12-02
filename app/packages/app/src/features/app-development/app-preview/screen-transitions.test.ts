import { describe, expect, it } from "vitest";
import {
  applyPreviewScreenChange,
  classifyPreviewScreenChange,
  initialPreviewScreenState,
  isViewablePreviewUrl,
  PREVIEW_FULL_GRANT,
  type PreviewScreenState,
  type PreviewViewerGrant,
} from "./screen-transitions";

const source = "browser-1";
const viewOnly: PreviewViewerGrant = { view: true, control: false };
const denied: PreviewViewerGrant = { view: false, control: false };

describe("isViewablePreviewUrl", () => {
  it("accepts http, https, and about:blank", () => {
    expect(isViewablePreviewUrl("https://accounts.google.com/signin")).toBe(true);
    expect(isViewablePreviewUrl("http://localhost:4173/")).toBe(true);
    expect(isViewablePreviewUrl("about:blank")).toBe(true);
  });

  it("fails closed for privileged and malformed values", () => {
    expect(isViewablePreviewUrl("file:///etc/passwd")).toBe(false);
    expect(isViewablePreviewUrl("javascript:alert(1)")).toBe(false);
    expect(isViewablePreviewUrl("data:text/html,hi")).toBe(false);
    expect(isViewablePreviewUrl("")).toBe(false);
    expect(isViewablePreviewUrl(undefined)).toBe(false);
  });
});

describe("classifyPreviewScreenChange", () => {
  it("follows an in-surface navigation", () => {
    expect(
      classifyPreviewScreenChange({
        sourceBrowserId: source,
        kind: "navigation",
        url: "https://app.example.com/dashboard",
        grant: PREVIEW_FULL_GRANT,
      }),
    ).toEqual({
      action: "follow",
      sourceBrowserId: source,
      url: "https://app.example.com/dashboard",
      kind: "navigation",
    });
  });

  it("follows an off-origin redirect so an OAuth return leg stays in the viewport", () => {
    expect(
      classifyPreviewScreenChange({
        sourceBrowserId: source,
        kind: "redirect",
        url: "https://accounts.google.com/o/oauth2/v2/auth",
        grant: PREVIEW_FULL_GRANT,
      }),
    ).toEqual({
      action: "follow",
      sourceBrowserId: source,
      url: "https://accounts.google.com/o/oauth2/v2/auth",
      kind: "redirect",
    });
  });

  it("captures a popup and preserves its window name", () => {
    expect(
      classifyPreviewScreenChange({
        sourceBrowserId: source,
        kind: "popup",
        url: "https://accounts.google.com/o/oauth2/v2/auth",
        name: " oauth ",
        grant: PREVIEW_FULL_GRANT,
      }),
    ).toEqual({
      action: "capture",
      sourceBrowserId: source,
      url: "https://accounts.google.com/o/oauth2/v2/auth",
      name: "oauth",
    });
  });

  it("captures an unnamed popup with a null name", () => {
    const change = classifyPreviewScreenChange({
      sourceBrowserId: source,
      kind: "popup",
      url: "about:blank",
      name: "   ",
      grant: PREVIEW_FULL_GRANT,
    });
    expect(change).toMatchObject({ action: "capture", name: null });
  });

  it("blocks a popup when the viewer lacks control authority", () => {
    expect(
      classifyPreviewScreenChange({
        sourceBrowserId: source,
        kind: "popup",
        url: "https://accounts.google.com/signin",
        grant: viewOnly,
      }),
    ).toEqual({ action: "blocked", sourceBrowserId: source, code: "PREVIEW_CONTROL_REQUIRED" });
  });

  it("blocks every change when the viewer is not admitted to view", () => {
    expect(
      classifyPreviewScreenChange({
        sourceBrowserId: source,
        kind: "navigation",
        url: "https://app.example.com/",
        grant: denied,
      }),
    ).toEqual({ action: "blocked", sourceBrowserId: source, code: "PREVIEW_ACCESS_DENIED" });
    expect(
      classifyPreviewScreenChange({
        sourceBrowserId: source,
        kind: "popup",
        url: "https://accounts.google.com/signin",
        grant: denied,
      }),
    ).toEqual({ action: "blocked", sourceBrowserId: source, code: "PREVIEW_ACCESS_DENIED" });
  });

  it("blocks an unsupported URL even with full authority", () => {
    expect(
      classifyPreviewScreenChange({
        sourceBrowserId: source,
        kind: "redirect",
        url: "file:///etc/passwd",
        grant: PREVIEW_FULL_GRANT,
      }),
    ).toEqual({ action: "blocked", sourceBrowserId: source, code: "PREVIEW_URL_BLOCKED" });
  });
});

describe("applyPreviewScreenChange", () => {
  const start: PreviewScreenState = initialPreviewScreenState("https://app.example.com/sign-up");

  it("updates the viewer target on navigation without blanking the captured surface", () => {
    const next = applyPreviewScreenChange(
      start,
      classifyPreviewScreenChange({
        sourceBrowserId: source,
        kind: "navigation",
        url: "https://app.example.com/welcome",
        grant: PREVIEW_FULL_GRANT,
      }),
    );
    expect(next).toEqual({
      url: "https://app.example.com/welcome",
      captured: null,
      blocked: null,
    });
  });

  it("records a captured popup while keeping the origin screen", () => {
    const next = applyPreviewScreenChange(
      start,
      classifyPreviewScreenChange({
        sourceBrowserId: source,
        kind: "popup",
        url: "https://accounts.google.com/o/oauth2/v2/auth",
        name: "oauth",
        grant: PREVIEW_FULL_GRANT,
      }),
    );
    expect(next.url).toBe("https://app.example.com/sign-up");
    expect(next.captured).toEqual({
      url: "https://accounts.google.com/o/oauth2/v2/auth",
      name: "oauth",
    });
    expect(next.blocked).toBeNull();
  });

  it("sets a visible block reason instead of an empty surface", () => {
    const next = applyPreviewScreenChange(
      start,
      classifyPreviewScreenChange({
        sourceBrowserId: source,
        kind: "popup",
        url: "https://accounts.google.com/signin",
        grant: viewOnly,
      }),
    );
    expect(next.url).toBe("https://app.example.com/sign-up");
    expect(next.captured).toBeNull();
    expect(next.blocked).toBe("PREVIEW_CONTROL_REQUIRED");
  });

  it("clears a previous block when the app navigates on", () => {
    const blocked = applyPreviewScreenChange(
      start,
      classifyPreviewScreenChange({
        sourceBrowserId: source,
        kind: "redirect",
        url: "file:///etc/passwd",
        grant: PREVIEW_FULL_GRANT,
      }),
    );
    expect(blocked.blocked).toBe("PREVIEW_URL_BLOCKED");
    const recovered = applyPreviewScreenChange(
      blocked,
      classifyPreviewScreenChange({
        sourceBrowserId: source,
        kind: "navigation",
        url: "https://app.example.com/welcome",
        grant: PREVIEW_FULL_GRANT,
      }),
    );
    expect(recovered.blocked).toBeNull();
    expect(recovered.url).toBe("https://app.example.com/welcome");
  });
});
