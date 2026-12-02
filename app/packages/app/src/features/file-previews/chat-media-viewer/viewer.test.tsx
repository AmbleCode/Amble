/**
 * @vitest-environment jsdom
 */
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const imageState = vi.hoisted(() => ({
  value: { status: "loading" } as Record<string, unknown>,
  occurrenceKeys: [] as string[],
}));
const videoState = vi.hoisted(() => ({ value: { status: "blocked" } as Record<string, unknown> }));

vi.mock("@/assistant-image/use-assistant-image", () => ({
  useAssistantImage: (input: { occurrenceKey: string }) => {
    imageState.occurrenceKeys.push(input.occurrenceKey);
    return imageState.value;
  },
}));

vi.mock("react-native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native")>();
  return {
    ...actual,
    Image: ({
      source,
      onLoad,
      onError,
      testID,
    }: {
      source: { uri: string };
      onLoad: (event: unknown) => void;
      onError: () => void;
      testID: string;
    }) => <img src={source.uri} onLoad={onLoad} onError={onError} data-testid={testID} alt="" />,
  };
});

vi.mock("@/features/file-previews/local-video-preview", () => ({
  useLocalVideoSource: () => videoState.value,
  LocalVideoViewer: () => <div data-testid="local-video-viewer-mock" />,
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [],
}));

vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: { sessions: Record<string, unknown> }) => unknown) =>
    selector({ sessions: {} }),
}));

vi.mock("@/features/agent-session/agent-artifacts", () => ({
  AgentArtifactUploadSheet: ({
    serverId,
    artifact,
  }: {
    serverId: string;
    artifact: { path: string };
  }) => <div data-testid="chat-audio-sheet" data-server={serverId} data-path={artifact.path} />,
}));

vi.mock("@/components/attachment-lightbox", () => ({
  AttachmentLightbox: ({
    source,
    placeholder,
  }: {
    source: { uri: string } | null;
    placeholder?: React.ReactNode;
  }) =>
    source ? <div data-testid="attachment-lightbox-mock" data-source={source.uri} /> : placeholder,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

import { ChatMediaViewerHost } from "./viewer";
import { useChatMediaViewerStore } from "./store";

beforeEach(() => {
  imageState.value = { status: "loading" };
  imageState.occurrenceKeys = [];
  videoState.value = { status: "blocked" };
  useChatMediaViewerStore.getState().close();
});

afterEach(cleanup);

function openImage(path = "output/shot.png") {
  useChatMediaViewerStore.getState().open({
    serverId: "server-1",
    workspaceRoot: "/Users/test/project",
    path,
    kind: "image",
    label: "shot.png",
  });
}

function openVideo() {
  useChatMediaViewerStore.getState().open({
    serverId: "server-1",
    workspaceRoot: "/Users/test/project",
    path: "output/clip.mp4",
    kind: "video",
    label: "clip.mp4",
  });
}

function openAudio() {
  useChatMediaViewerStore.getState().open({
    serverId: "server-1",
    workspaceRoot: "/Users/test/project",
    path: "output/voice.mp3",
    kind: "audio",
    label: "voice.mp3",
  });
}

describe("ChatMediaViewerHost", () => {
  it("renders nothing until a request opens", () => {
    const { container } = render(<ChatMediaViewerHost />);
    expect(container.querySelector('[data-testid="chat-media-backdrop"]')).toBeNull();
  });

  it("opens a linked audio recording in the shared audio player", () => {
    openAudio();

    render(<ChatMediaViewerHost />);

    const sheet = screen.getByTestId("chat-audio-sheet");
    expect(sheet.getAttribute("data-server")).toBe("server-1");
    expect(sheet.getAttribute("data-path")).toBe("output/voice.mp3");
  });

  it("shows an explicit unavailable message for a failed image", () => {
    imageState.value = { status: "failed", message: "Image unavailable" };
    openImage();

    render(<ChatMediaViewerHost />);

    expect(screen.getByTestId("chat-media-message").textContent).toBe("Image unavailable");
    expect(screen.getByTestId("chat-media-retry")).toBeTruthy();
  });

  it("retries a failed image with a new acquisition attempt for the same request", () => {
    imageState.value = { status: "failed", message: "Image unavailable" };
    openImage();
    const view = render(<ChatMediaViewerHost />);
    expect(imageState.occurrenceKeys.at(-1)).toBe("chat-media:server-1:output/shot.png:0");

    imageState.value = { status: "loading", binding: null, aspectRatio: null };
    fireEvent.click(screen.getByTestId("chat-media-retry"));
    view.rerender(<ChatMediaViewerHost />);
    expect(imageState.occurrenceKeys.at(-1)).toBe("chat-media:server-1:output/shot.png:1");
    expect(screen.getByTestId("chat-media-loading")).toBeTruthy();
    expect(screen.queryByTestId("chat-media-message")).toBeNull();
  });

  it("opens the attachment lightbox for a loaded image", () => {
    imageState.value = {
      status: "loaded",
      binding: { uri: "blob:shot" },
      aspectRatio: 1.5,
    };
    openImage();

    render(<ChatMediaViewerHost />);

    expect(screen.getByTestId("attachment-lightbox-mock").getAttribute("data-source")).toBe(
      "blob:shot",
    );
  });

  it("mounts the acquired image so a successful decode can leave loading", () => {
    const onLoad = vi.fn(() => {
      imageState.value = {
        status: "loaded",
        binding: { uri: "blob:shot" },
        aspectRatio: 1.5,
      };
    });
    imageState.value = {
      status: "loading",
      binding: { uri: "blob:shot", onRef: vi.fn(), onLoad, onError: vi.fn() },
      aspectRatio: null,
    };
    openImage();

    const view = render(<ChatMediaViewerHost />);
    expect(screen.getByTestId("chat-media-loading")).toBeTruthy();
    const probe = screen.getByTestId("chat-media-image-probe");
    expect(probe.getAttribute("src")).toBe("blob:shot");
    act(() => fireEvent.load(probe));
    expect(onLoad).toHaveBeenCalledOnce();
    view.rerender(<ChatMediaViewerHost />);
    expect(screen.queryByTestId("chat-media-loading")).toBeNull();
    expect(screen.getByTestId("attachment-lightbox-mock").getAttribute("data-source")).toBe(
      "blob:shot",
    );
  });

  it("replaces loading with an error when the acquired image cannot decode", () => {
    const onError = vi.fn(() => {
      imageState.value = { status: "failed", message: "Image unavailable" };
    });
    imageState.value = {
      status: "loading",
      binding: { uri: "blob:broken", onRef: vi.fn(), onLoad: vi.fn(), onError },
      aspectRatio: null,
    };
    openImage();

    const view = render(<ChatMediaViewerHost />);
    act(() => fireEvent.error(screen.getByTestId("chat-media-image-probe")));
    expect(onError).toHaveBeenCalledOnce();
    view.rerender(<ChatMediaViewerHost />);
    expect(screen.queryByTestId("chat-media-loading")).toBeNull();
    expect(screen.getByTestId("chat-media-message").textContent).toBe("Image unavailable");
  });

  it("closes a pending preview and starts a fresh binding for the next image", () => {
    imageState.value = {
      status: "loading",
      binding: { uri: "blob:first", onRef: vi.fn(), onLoad: vi.fn(), onError: vi.fn() },
      aspectRatio: null,
    };
    openImage();
    const view = render(<ChatMediaViewerHost />);
    expect(screen.getByTestId("chat-media-image-probe").getAttribute("src")).toBe("blob:first");

    act(() => useChatMediaViewerStore.getState().close());
    expect(screen.queryByTestId("chat-media-loading")).toBeNull();
    imageState.value = {
      status: "loading",
      binding: { uri: "blob:second", onRef: vi.fn(), onLoad: vi.fn(), onError: vi.fn() },
      aspectRatio: null,
    };
    act(() => openImage("output/second.png"));
    view.rerender(<ChatMediaViewerHost />);
    expect(screen.getByTestId("chat-media-image-probe").getAttribute("src")).toBe("blob:second");
  });

  it("explains a blocked video instead of rendering a player", () => {
    videoState.value = { status: "blocked" };
    openVideo();

    render(<ChatMediaViewerHost />);

    expect(screen.getByTestId("chat-media-message").textContent).toBe("panels.file.videoLocalOnly");
    expect(screen.queryByTestId("local-video-viewer-mock")).toBeNull();
  });

  it("renders the player once the video source is ready", () => {
    videoState.value = { status: "ready", uri: "http://host/video" };
    openVideo();

    render(<ChatMediaViewerHost />);

    expect(screen.getByTestId("local-video-viewer-mock")).toBeTruthy();
  });
});
