/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBrowserRecord } from "@/desktop/browser/store/state";
import { useBrowserStore } from "@/desktop/browser/store";
import type { WorkspaceTabDescriptor } from "@/screens/workspace/workspace-tabs-types";
import { bindBrowserWebviewAudio, chromiumBrowserTabId } from ".";

function guest() {
  const element = document.createElement("webview") as unknown as HTMLElement & {
    setAudioMuted: ReturnType<typeof vi.fn>;
  };
  element.setAudioMuted = vi.fn();
  return element;
}

function seed(audioMuted: boolean) {
  const record = createBrowserRecord({ browserId: "b1", initialUrl: "https://a.test", now: 0 });
  useBrowserStore.setState({ browsersById: { b1: { ...record, audioMuted } } });
}

afterEach(() => useBrowserStore.setState({ browsersById: {} }));

describe("browser tab audio", () => {
  it("offers mute only for ordinary Electron browser tabs", () => {
    const browser = (state?: unknown) =>
      ({
        key: "b",
        tabId: "b",
        kind: "browser",
        target: { kind: "browser", browserId: "b1" },
        state,
      }) as unknown as WorkspaceTabDescriptor;
    expect(chromiumBrowserTabId(browser(), true)).toBe("b1");
    expect(chromiumBrowserTabId(browser(), false)).toBeNull();
    expect(chromiumBrowserTabId(browser({ ambleView: "studio" }), true)).toBeNull();
    expect(
      chromiumBrowserTabId(
        { ...browser(), target: { kind: "agent", agentId: "a" } } as WorkspaceTabDescriptor,
        true,
      ),
    ).toBeNull();
  });

  it("waits for dom-ready, follows the store, and stops after disposal", () => {
    seed(true);
    const webview = guest();
    const dispose = bindBrowserWebviewAudio(webview, "b1");
    expect(webview.setAudioMuted).not.toHaveBeenCalled();
    webview.dispatchEvent(new Event("dom-ready"));
    expect(webview.setAudioMuted).toHaveBeenLastCalledWith(true);
    useBrowserStore.getState().updateBrowser("b1", { audioMuted: false });
    expect(webview.setAudioMuted).toHaveBeenLastCalledWith(false);
    // A replacement attachment is not ready until its own dom-ready.
    webview.dispatchEvent(new Event("did-attach"));
    webview.setAudioMuted.mockClear();
    useBrowserStore.getState().updateBrowser("b1", { audioMuted: true });
    expect(webview.setAudioMuted).not.toHaveBeenCalled();
    webview.dispatchEvent(new Event("dom-ready"));
    expect(webview.setAudioMuted).toHaveBeenLastCalledWith(true);
    dispose();
    webview.setAudioMuted.mockClear();
    useBrowserStore.getState().updateBrowser("b1", { audioMuted: false });
    expect(webview.setAudioMuted).not.toHaveBeenCalled();
  });

  it("applies the saved state immediately to a guest that is already ready", () => {
    seed(true);
    const webview = guest();
    const dispose = bindBrowserWebviewAudio(webview, "b1", true);
    expect(webview.setAudioMuted).toHaveBeenCalledWith(true);
    dispose();
  });
});
