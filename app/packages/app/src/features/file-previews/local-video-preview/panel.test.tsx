/**
 * @vitest-environment jsdom
 */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VideoFilePane } from "./panel";
import type { LocalVideoSourceState } from "./use-local-video-source";

const state = vi.hoisted(() => ({
  source: { status: "loading" } as LocalVideoSourceState,
  active: true,
  download: vi.fn(),
}));

vi.mock("./use-local-video-source", () => ({ useLocalVideoSource: () => state.source }));
vi.mock("./viewer", () => ({
  LocalVideoViewer: ({ uri }: { uri: string }) => <div data-testid="player">{uri}</div>,
}));
vi.mock("@/components/retained-panel", () => ({ useRetainedPanelActive: () => state.active }));
vi.mock("@/hooks/use-app-visible", () => ({ useAppVisible: () => true }));
vi.mock("@/hooks/use-file-download", () => ({ useFileDownload: () => state.download }));
vi.mock("@/runtime/host-runtime", () => ({ useHosts: () => [] }));
vi.mock("@/stores/session-store", () => ({ useSessionStore: () => null }));
vi.mock("@/components/ui/loading-spinner", () => ({ LoadingSpinner: () => null }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onPress }: { children: React.ReactNode; onPress(): void }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

function renderPane() {
  return render(<VideoFilePane serverId="host" workspaceRoot="/work" path="out/clip.mp4" />);
}

beforeEach(() => {
  state.active = true;
  state.download.mockReset();
});
afterEach(cleanup);

describe("VideoFilePane", () => {
  it("plays a ready video", () => {
    state.source = { status: "ready", uri: "blob:clip" };
    renderPane();
    expect(screen.getByTestId("player").textContent).toBe("blob:clip");
  });

  it.each([
    [{ status: "blocked" } as const, "panels.file.videoLocalOnly"],
    [{ status: "error", message: "Could not open this video." } as const, "Could not open"],
  ])("says why it cannot play and offers Download: %o", (source, message) => {
    state.source = source;
    renderPane();
    expect(screen.getByText(message, { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByText("workspace.fileActions.download"));
    expect(state.download).toHaveBeenCalledWith(expect.objectContaining({ fileName: "clip.mp4" }));
  });

  it("releases the player while the tab is hidden", () => {
    state.source = { status: "ready", uri: "blob:clip" };
    state.active = false;
    renderPane();
    expect(screen.queryByTestId("player")).toBeNull();
  });
});
