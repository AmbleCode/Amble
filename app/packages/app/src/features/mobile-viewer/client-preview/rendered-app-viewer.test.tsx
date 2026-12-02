/** @vitest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { RenderedAppViewer } from "./rendered-app-viewer";
import { SharedBuildDownloads } from "./shared-build-downloads";
import type { AppStreamClient, AppRenderedSession } from "./browser-channel";

vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      create: (value: unknown) => (typeof value === "function" ? value(lightTheme) : value),
    },
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    withUnistyles: (component: unknown) => component,
  };
});
const mounted: { root: ReturnType<typeof createRoot>; container: HTMLDivElement }[] = [];
afterEach(async () => {
  for (const item of mounted.splice(0)) {
    await act(async () => item.root.unmount());
    item.container.remove();
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function session(): AppRenderedSession {
  return {
    width: 1280,
    height: 800,
    frame: vi.fn(async () => new Uint8Array([255, 216, 255, 217])),
    input: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
  };
}
function client(open: AppStreamClient["openRendered"]): AppStreamClient {
  return {
    openRendered: vi.fn(open),
    openNative: vi.fn(),
    open: vi.fn(),
    openBuildDownloads: vi.fn(async () => ({
      releaseId: "r",
      files: [],
      read: vi.fn(),
      close: vi.fn(async () => undefined),
    })),
    enroll: vi.fn(),
    enrollTeam: vi.fn(),
    connections: () => [],
    refreshLinks: vi.fn(),
  };
}
async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  URL.createObjectURL = vi.fn(() => "blob:test-frame");
  URL.revokeObjectURL = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  mounted.push({ root, container });
  return {
    container,
    async render(node: React.ReactElement) {
      await act(async () => root.render(node));
    },
  };
}
const back = () => undefined;
test("a switched rendered app reopens its credential and discards the old frames", async () => {
  vi.useFakeTimers();
  const first = session(),
    next = session();
  vi.mocked(first.frame).mockRejectedValue(new Error("PREVIEW_SOURCE_CHANGED"));
  const ports = client(vi.fn().mockResolvedValueOnce(first).mockResolvedValue(next));
  const view = await mount();
  await view.render(
    <RenderedAppViewer client={ports} connectionId="saved" title="Notes" onBack={back} />,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(ports.openRendered).toHaveBeenCalledTimes(2);
  expect(first.close).toHaveBeenCalled();
  expect(view.container.textContent).not.toContain("App disconnected");
});
test("recipient uses the real rendered frame/input owner and retires it after revocation", async () => {
  vi.useFakeTimers();
  const current = session();
  const ports = client(async () => current);
  const view = await mount();
  await view.render(
    <RenderedAppViewer
      client={ports}
      connectionId="exact-build"
      title="Shared running build"
      downloads
      onBack={back}
    />,
  );
  expect(ports.openRendered).toHaveBeenCalledWith("exact-build", expect.any(AbortSignal));
  expect(ports.open).not.toHaveBeenCalled();
  expect(view.container.querySelector("img")?.getAttribute("src")).toBe("blob:test-frame");
  const keyboard = view.container.querySelector("textarea")!;
  await act(async () => {
    keyboard.focus();
    keyboard.value = "hello";
    keyboard.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(current.input).toHaveBeenCalledWith({ kind: "text", text: "hello" });
  const download = Array.from(view.container.querySelectorAll("button,[role=button]")).find(
    (node) => node.textContent === "Download build",
  )!;
  await act(async () => (download as HTMLElement).click());
  expect(view.container.textContent).toContain("No build files available");
  vi.mocked(current.frame).mockRejectedValue(new Error("PREVIEW_ACCESS_REVOKED"));
  await act(async () => vi.advanceTimersByTimeAsync(50));
  expect(current.close).toHaveBeenCalled();
  expect(view.container.querySelector('[data-testid="build-files-list"]')).toBeNull();
  expect(view.container.textContent).toContain("Reopen to check access");
});
test("late rendered opening closes the retired app and cannot replace a new selection", async () => {
  let resolve!: (value: AppRenderedSession) => void;
  const old = session();
  const latest = session();
  const ports = client(async (id) =>
    id === "old"
      ? new Promise((done) => {
          resolve = done;
        })
      : latest,
  );
  const view = await mount();
  await view.render(
    <RenderedAppViewer client={ports} connectionId="old" title="Old" onBack={back} />,
  );
  await view.render(
    <RenderedAppViewer client={ports} connectionId="new" title="New" onBack={back} />,
  );
  await act(async () => resolve(old));
  expect(old.close).toHaveBeenCalledTimes(1);
  expect(latest.frame).toHaveBeenCalled();
  expect(view.container.textContent).toContain("New");
  expect(view.container.textContent).not.toContain("Download build");
  expect(ports.openBuildDownloads).not.toHaveBeenCalled();
});
test("an explicitly granted download can open independently of rendered or desktop streaming", async () => {
  const ports = client(vi.fn());
  const view = await mount();
  await view.render(<SharedBuildDownloads client={ports} connectionId="files-only" />);
  expect(ports.openBuildDownloads).not.toHaveBeenCalled();
  await act(async () => (view.container.querySelector("[role=button]") as HTMLElement).click());
  expect(ports.openBuildDownloads).toHaveBeenCalledWith("files-only", expect.any(AbortSignal));
  expect(ports.open).not.toHaveBeenCalled();
  expect(ports.openRendered).not.toHaveBeenCalled();
});
