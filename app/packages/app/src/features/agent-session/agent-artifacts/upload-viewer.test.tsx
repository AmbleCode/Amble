/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DownloadableArtifact } from "./download";
import { AgentArtifactUploadSheet } from "./upload-viewer";
import {
  PREVIEW_IDLE_TIMEOUT_MS,
  PREVIEW_RELAY_IDLE_TIMEOUT_MS,
} from "@/features/preview-lifecycle/preview-idle";

const mocks = vi.hoisted(() => ({
  preview: vi.fn(),
  openDesktopTarget: vi.fn().mockResolvedValue(undefined),
  openTargets: [] as { id: string; label: string; kind: string; icon: unknown }[],
  isLocalDaemon: true,
  download: vi.fn(),
  videoSource: vi.fn(),
  uploadsSupported: true,
  config: null as { previewIdle: { localMinutes: 120; relayMinutes: 30 } } | null,
  route: "direct" as "direct" | "relay",
  client: {
    isConnected: true,
    getConnectionRoute: () => ({ type: mocks.route }),
    getConnectionState: () => ({ status: "connected" }),
    subscribeConnectionStatus: () => () => {},
  },
}));

vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    children,
    header,
  }: {
    children: React.ReactNode;
    header: { title: string; actions?: React.ReactNode };
  }) => (
    <div data-testid="sheet">
      <h1>{header.title}</h1>
      {header.actions}
      {children}
    </div>
  ),
  SheetHeaderIconButton: ({
    accessibilityLabel,
    onPress,
    disabled,
    testID,
  }: {
    accessibilityLabel: string;
    onPress: () => void;
    disabled?: boolean;
    testID?: string;
  }) => (
    <button
      type="button"
      aria-label={accessibilityLabel}
      onClick={onPress}
      disabled={disabled}
      data-testid={testID}
    />
  ),
}));
vi.mock("@/components/markdown/renderer", () => ({
  MarkdownRenderer: ({ text }: { text: string }) => (
    <article data-testid="markdown-rendered">{text}</article>
  ),
}));
vi.mock("@/components/zoomable-viewport/image", () => ({
  ZoomableImage: ({ uri }: { uri: string }) => <img data-testid="zoomable" src={uri} alt="" />,
}));
vi.mock("@/file-pane/pdf-preview", () => ({
  FilePdfPreview: ({ onDownload }: { onDownload: () => void }) => (
    <div data-testid="pdf-rendered">
      <button type="button" onClick={onDownload}>
        Reader download
      </button>
    </div>
  ),
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: () => mocks.isLocalDaemon,
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({ config: mocks.config }),
}));
vi.mock("@/workspace/desktop-open-targets", () => ({
  openDesktopTarget: mocks.openDesktopTarget,
  useDesktopOpenTargets: () => ({
    targets: mocks.openTargets,
    isAvailable: mocks.isLocalDaemon,
  }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [],
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeSnapshot: () => ({ client: mocks.client }),
}));
vi.mock("@/stores/download-store", () => ({
  useDownloadStore: (selector: (state: { startDownload: () => void }) => unknown) =>
    selector({ startDownload: mocks.download }),
}));
vi.mock("@/features/file-previews/local-video-preview", () => ({
  LocalVideoViewer: () => <div data-testid="video-player" />,
  useLocalVideoSource: mocks.videoSource,
}));
vi.mock("./upload-audio-player", () => ({ UploadAudioPlayer: () => null }));
vi.mock("./upload-video", () => ({ UploadVideo: () => null }));
vi.mock("./use-upload-preview", () => ({
  useUploadPreview: (input: { artifact: DownloadableArtifact }) => mocks.preview(input),
}));

vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        server: {
          client: { requestDownloadToken: vi.fn(), requestUploadDownloadToken: vi.fn() },
          serverInfo: { features: { uploadDownload: mocks.uploadsSupported } },
        },
      },
    }),
}));

const SERVER_ID = "server";
/** A computer whose owner chose two hours for Local previews. */
const TWO_HOURS_LOCAL = { previewIdle: { localMinutes: 120, relayMinutes: 30 } } as const;

function workspaceArtifact(label: string, mimeType: string): DownloadableArtifact {
  return {
    kind: "generated",
    id: `generated:/repo/${label}`,
    cwd: "/repo",
    path: `output/${label}`,
    label,
    mimeType,
    tier: "deliverable",
  };
}

function renderSheet(artifact: DownloadableArtifact) {
  return render(
    <AgentArtifactUploadSheet serverId={SERVER_ID} artifact={artifact} onClose={vi.fn()} />,
  );
}

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.clearAllMocks();
  mocks.openDesktopTarget.mockResolvedValue(undefined);
  mocks.isLocalDaemon = true;
  mocks.config = null;
  mocks.route = "direct";
  mocks.openTargets = [
    { id: "system-default", label: "Default application", kind: "editor", icon: {} },
  ];
  mocks.preview.mockReturnValue({ status: "idle" });
  mocks.videoSource.mockReturnValue({ status: "blocked" });
  mocks.uploadsSupported = true;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("agent artifact viewer", () => {
  it("an older host without upload support retains its update prompt without playback requests", () => {
    mocks.uploadsSupported = false;
    renderSheet({
      kind: "file",
      id: "upload",
      path: "/uploads/clip.mp4",
      label: "clip.mp4",
      mimeType: "video/mp4",
    });
    expect(screen.getByText(/This host cannot open uploaded files yet/)).toBeTruthy();
    expect(mocks.videoSource).not.toHaveBeenCalled();
  });
  it.each(["generated", "file"] as const)(
    "%s videos require downloads on remote connections",
    (kind) => {
      const artifact =
        kind === "generated"
          ? workspaceArtifact("clip.mp4", "video/mp4")
          : {
              kind: "file" as const,
              id: "upload",
              path: "/uploads/clip.mp4",
              label: "clip.mp4",
              mimeType: "video/mp4",
            };
      renderSheet(artifact);
      expect(
        screen.getByText(/Download this video to play it over a remote connection/),
      ).toBeTruthy();
      expect(screen.queryByTestId("video-player")).toBeNull();
      expect(mocks.preview).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
      fireEvent.click(screen.getByTestId("agent-artifact-upload-download"));
      expect(mocks.download).toHaveBeenCalledWith(expect.objectContaining({ path: artifact.path }));
    },
  );

  it("uploaded LAN videos use upload authority and the shared player on older peers", () => {
    mocks.videoSource.mockReturnValue({ status: "ready", uri: "blob:lan-video" });
    renderSheet({
      kind: "file",
      id: "upload",
      path: "/uploads/clip.mp4",
      label: "clip.mp4",
      mimeType: "video/mp4",
    });
    expect(screen.getByTestId("video-player")).toBeTruthy();
    expect(mocks.videoSource).toHaveBeenCalledWith(
      expect.objectContaining({ cwd: null, uploadPath: "/uploads/clip.mp4" }),
    );
    expect(mocks.preview).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
  });

  it("uses ordinary Close after relay inactivity and resets the deadline only for viewer input", () => {
    vi.useFakeTimers();
    mocks.route = "relay";
    const close = vi.fn();
    const artifact = workspaceArtifact("image.png", "image/png");
    const sheet = render(
      <AgentArtifactUploadSheet serverId={SERVER_ID} artifact={artifact} onClose={close} />,
    );
    act(() => vi.advanceTimersByTime(PREVIEW_RELAY_IDLE_TIMEOUT_MS - 1));
    fireEvent.pointerDown(screen.getByTestId("agent-artifact-upload-viewer"));
    // An ordinary status render preserves the same deadline and artifact identity.
    sheet.rerender(
      <AgentArtifactUploadSheet serverId={SERVER_ID} artifact={artifact} onClose={close} />,
    );
    act(() => vi.advanceTimersByTime(PREVIEW_RELAY_IDLE_TIMEOUT_MS - 1));
    expect(close).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(close).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("agent-artifact-upload-download")).toBeTruthy();
  });

  it("keeps a local viewer open when nothing is saved", () => {
    vi.useFakeTimers();
    const close = vi.fn();
    render(
      <AgentArtifactUploadSheet
        serverId={SERVER_ID}
        artifact={workspaceArtifact("image.png", "image/png")}
        onClose={close}
      />,
    );
    act(() => vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS * 2));
    expect(close).not.toHaveBeenCalled();
  });

  it("retains a local viewer through the relay inactivity deadline", () => {
    vi.useFakeTimers();
    mocks.config = TWO_HOURS_LOCAL;
    const close = vi.fn();
    render(
      <AgentArtifactUploadSheet
        serverId={SERVER_ID}
        artifact={workspaceArtifact("image.png", "image/png")}
        onClose={close}
      />,
    );
    act(() => vi.advanceTimersByTime(PREVIEW_RELAY_IDLE_TIMEOUT_MS * 2));
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByTestId("agent-artifact-upload-download")).toBeTruthy();
    act(() =>
      vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS - PREVIEW_RELAY_IDLE_TIMEOUT_MS * 2 - 1),
    );
    expect(close).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("renders a markdown document as markdown instead of raw source", () => {
    mocks.preview.mockReturnValue({ status: "ready", source: { kind: "text", text: "# Tracker" } });
    renderSheet(workspaceArtifact("tracker.md", "application/octet-stream"));

    expect(screen.getByTestId("markdown-rendered").textContent).toBe("# Tracker");
    expect(screen.queryByTestId("agent-artifact-upload-text")).toBeNull();
  });

  it("keeps a spreadsheet CSV as selectable text", () => {
    mocks.preview.mockReturnValue({ status: "ready", source: { kind: "text", text: "a,b\n1,2" } });
    renderSheet(workspaceArtifact("budget.csv", "application/octet-stream"));

    expect(screen.getByTestId("agent-artifact-upload-text").textContent).toBe("a,b\n1,2");
    expect(screen.queryByTestId("markdown-rendered")).toBeNull();
  });

  it("renders authorized PDF bytes through the shared reader and retains local external opening", () => {
    mocks.preview.mockReturnValue({
      status: "ready",
      source: { kind: "pdf", bytes: new Uint8Array([1]) },
    });
    renderSheet(workspaceArtifact("report.pdf", "application/octet-stream"));

    expect(screen.getByTestId("pdf-rendered")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open report.pdf on this computer" })).toBeTruthy();
    expect(screen.queryByText(/No preview for this file type/)).toBeNull();
    expect(screen.queryByTestId("agent-artifact-upload-download")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reader download" }));
    expect(mocks.download).toHaveBeenCalledWith(
      expect.objectContaining({
        serverId: "server",
        scopeId: "/repo",
        path: "output/report.pdf",
        fileName: "report.pdf",
      }),
    );
  });

  it("hands a PDF to the host's default application with an absolute path", () => {
    renderSheet(workspaceArtifact("report.pdf", "application/octet-stream"));

    fireEvent.click(screen.getByRole("button", { name: "Open report.pdf on this computer" }));
    expect(mocks.openDesktopTarget).toHaveBeenCalledWith({
      editorId: "system-default",
      workspacePath: "/repo",
      filePath: "/repo/output/report.pdf",
    });
  });

  it("reports a host refusal instead of failing silently", async () => {
    mocks.openDesktopTarget.mockRejectedValue(new Error("Path does not exist"));
    renderSheet(workspaceArtifact("report.pdf", "application/octet-stream"));

    fireEvent.click(screen.getByRole("button", { name: "Open report.pdf on this computer" }));
    expect(await screen.findByText("Could not open this file on this computer.")).toBeTruthy();
  });

  it("keeps an outside-workspace local action without exposing its absolute path on refusal", async () => {
    const outside = {
      ...workspaceArtifact("report.pdf", "application/octet-stream"),
      cwd: "/",
      path: "/private/missing.pdf",
    };
    mocks.openDesktopTarget.mockRejectedValue(
      new Error("Path does not exist: /private/missing.pdf"),
    );
    renderSheet(outside);

    fireEvent.click(screen.getByRole("button", { name: "Open report.pdf on this computer" }));
    expect(mocks.openDesktopTarget).toHaveBeenCalledWith({
      editorId: "system-default",
      workspacePath: "/",
      filePath: "/private/missing.pdf",
    });
    expect(await screen.findByText("Could not open this file on this computer.")).toBeTruthy();
    expect(screen.queryByText(/\/private\/missing\.pdf/)).toBeNull();
  });

  it("withholds the host action when the host is remote or the bridge is absent", () => {
    mocks.isLocalDaemon = false;
    renderSheet(workspaceArtifact("report.pdf", "application/octet-stream"));
    expect(screen.queryByTestId("agent-artifact-upload-open-on-host")).toBeNull();
  });

  it("offers no host action for a format the app renders itself", () => {
    mocks.preview.mockReturnValue({ status: "ready", source: { kind: "text", text: "# Spec" } });
    renderSheet(workspaceArtifact("spec.md", "application/octet-stream"));

    expect(screen.queryByTestId("agent-artifact-upload-open-on-host")).toBeNull();
    expect(screen.getByTestId("markdown-rendered")).toBeTruthy();
  });

  it("always keeps the download action available", () => {
    renderSheet(workspaceArtifact("report.pdf", "application/octet-stream"));
    expect(screen.getByTestId("agent-artifact-upload-download")).toBeTruthy();
  });

  it("shows a calm no-longer-available state when the preview finds the artifact gone", () => {
    mocks.preview.mockReturnValue({ status: "unavailable" });
    renderSheet(workspaceArtifact("report.pdf", "application/pdf"));
    expect(screen.getByTestId("agent-artifact-upload-unavailable").textContent).toBe(
      "This artifact is no longer available.",
    );
    expect(screen.queryByTestId("agent-artifact-upload-download")).toBeNull();
  });

  it("shows the same calm state for an artifact the host already marked missing", () => {
    renderSheet({ ...workspaceArtifact("gone.pdf", "application/pdf"), unavailable: true });
    expect(screen.getByText("This artifact is no longer available.")).toBeTruthy();
    expect(screen.queryByTestId("agent-artifact-upload-download")).toBeNull();
  });
});
