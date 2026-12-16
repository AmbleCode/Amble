/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  image: { status: "loading", binding: null, aspectRatio: null } as Record<string, unknown>,
  modalSequence: 0,
  attempts: [] as string[],
}));
vi.mock("@/features/agent-session/agent-artifacts", () => ({
  AgentArtifactUploadSheet: () => null,
}));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@/constants/platform", () => ({ isWeb: false, isNative: true }));
vi.mock("@/assistant-image/use-assistant-image", () => ({
  useAssistantImage: ({ occurrenceKey }: { occurrenceKey: string }) => {
    fixture.attempts.push(occurrenceKey);
    return fixture.image;
  },
}));
vi.mock("@/runtime/host-runtime", () => ({ useHosts: () => [] }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) => select({ sessions: {} }),
}));
vi.mock("@/features/file-previews/local-video-preview", () => ({
  useLocalVideoSource: () => ({ status: "blocked" }),
  LocalVideoViewer: () => null,
}));
vi.mock("react-native", async (original) => ({
  ...(await original<typeof import("react-native")>()),
  Modal: ({ children, onRequestClose }: { children: React.ReactNode; onRequestClose(): void }) => {
    const [identity] = React.useState(() => ++fixture.modalSequence);
    return (
      <div data-testid="native-modal-fixture" data-identity={identity}>
        <button type="button" data-testid="native-request-close" onClick={onRequestClose}>
          Dismiss modal
        </button>
        {children}
      </div>
    );
  },
  Image: ({
    source,
    onLoad,
    onError,
    testID,
  }: {
    source: { uri: string };
    onLoad(): void;
    onError(): void;
    testID: string;
  }) => <img src={source.uri} onLoad={onLoad} onError={onError} data-testid={testID} alt="" />,
}));
vi.mock("react-native-gesture-handler", () => ({
  GestureHandlerRootView: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    withUnistyles: (component: unknown) => component,
    StyleSheet: {
      create: (factory: unknown) => (typeof factory === "function" ? factory(lightTheme) : factory),
    },
  };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
vi.mock("lucide-react-native", () => ({
  X: () => null,
  ExternalLink: () => null,
  TriangleAlert: () => null,
  Check: () => null,
  Copy: () => null,
}));
vi.mock("@/attachments/use-attachment-preview-url", () => ({
  useAttachmentPreviewUrl: () => ({ status: "loading" }),
}));
vi.mock("@/window-layout", () => ({
  WindowSafeArea: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/utils/desktop-window", () => ({
  WindowChromeRootRegion: ({ children }: { children: React.ReactNode }) => children,
  WindowChromeSafeArea: () => null,
}));
vi.mock("@/features/preview-lifecycle/preview-idle", () => ({
  IdlePreview: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/overlay-root", () => ({
  OVERLAY_Z: { modal: 0, popover: 0, toast: 0 },
  useGlobalOverlayLayer: () => 0,
  useGlobalWebOverlayLayer: () => 0,
  useWebOverlayRegistration: () => () => undefined,
}));
vi.mock("@/components/ui/pane-content-toolbar", () => ({
  ToolbarButton: ({
    children,
    testID,
    onPress,
  }: {
    children: React.ReactNode;
    testID: string;
    onPress(): void;
  }) => (
    <button type="button" data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/zoomable-viewport/image", () => ({
  ZoomableImage: ({
    uri,
    actions,
    onError,
  }: {
    uri: string;
    actions: Array<{ testID: string; onPress(): void }>;
    onError(): void;
  }) => (
    <div data-testid="image-viewer-fixture" data-source={uri}>
      {actions.map((action) => (
        <button
          type="button"
          key={action.testID}
          data-testid={action.testID}
          onClick={action.onPress}
        >
          Close image
        </button>
      ))}
      <button type="button" data-testid="image-decode-failure" onClick={onError}>
        Fail decode
      </button>
    </div>
  ),
}));

import { ChatMediaViewerHost } from "./viewer";
import { useChatMediaViewerStore } from "./store";

beforeEach(() => {
  fixture.modalSequence = 0;
  fixture.image = { status: "loading", binding: null, aspectRatio: null };
  fixture.attempts = [];
  useChatMediaViewerStore.getState().open({
    serverId: "windows-host",
    workspaceRoot: "C:/project",
    path: "C:/project/output/picker-dark-390.png",
    kind: "image",
    label: "picker-dark-390.png",
  });
});
afterEach(() => {
  cleanup();
  useChatMediaViewerStore.getState().close();
});

test("keeps the same native modal while a linked image loads and then opens", () => {
  const view = render(<ChatMediaViewerHost />);
  const modal = screen.getByTestId("native-modal-fixture");
  fixture.image = { status: "loaded", binding: { uri: "file:///preview.png" }, aspectRatio: 0.5 };
  view.rerender(<ChatMediaViewerHost />);
  expect(screen.getByTestId("image-viewer-fixture").getAttribute("data-source")).toBe(
    "file:///preview.png",
  );
  expect(screen.getByTestId("native-modal-fixture")).toBe(modal);
  expect(fixture.modalSequence).toBe(1);
  fireEvent.click(screen.getByTestId("attachment-lightbox-close"));
  expect(screen.queryByTestId("native-modal-fixture")).toBeNull();
  expect(useChatMediaViewerStore.getState().request).toBeNull();
});

test("failure and retry keep one modal and retry the same host image", () => {
  fixture.image = { status: "failed", message: "Image unavailable" };
  const view = render(<ChatMediaViewerHost />);
  const modal = screen.getByTestId("native-modal-fixture");
  const originalAttempt = fixture.attempts.at(-1);
  fixture.image = { status: "loading", binding: null, aspectRatio: null };
  fireEvent.click(screen.getByTestId("chat-media-retry"));
  expect(fixture.attempts.at(-1)).not.toBe(originalAttempt);
  expect(screen.getByTestId("native-modal-fixture")).toBe(modal);
  fixture.image = { status: "loaded", binding: { uri: "file:///retry.png" }, aspectRatio: 0.5 };
  view.rerender(<ChatMediaViewerHost />);
  expect(screen.getByTestId("native-modal-fixture")).toBe(modal);
  expect(fixture.modalSequence).toBe(1);
});

test("a failed image remains dismissible through the native close request", () => {
  const view = render(<ChatMediaViewerHost />);
  const modal = screen.getByTestId("native-modal-fixture");
  fixture.image = { status: "failed", message: "Image unavailable" };
  view.rerender(<ChatMediaViewerHost />);
  expect(screen.getByTestId("chat-media-message").textContent).toBe("Image unavailable");
  expect(screen.getByTestId("native-modal-fixture")).toBe(modal);
  fireEvent.click(screen.getByTestId("native-request-close"));
  expect(useChatMediaViewerStore.getState().request).toBeNull();
});

test("a cached image decode failure retains a reachable close action", () => {
  fixture.image = { status: "loaded", binding: { uri: "file:///cached.png" }, aspectRatio: 0.5 };
  render(<ChatMediaViewerHost />);
  const modal = screen.getByTestId("native-modal-fixture");
  fireEvent.click(screen.getByTestId("image-decode-failure"));
  expect(screen.getByTestId("native-modal-fixture")).toBe(modal);
  fireEvent.click(screen.getByTestId("attachment-lightbox-close"));
  expect(useChatMediaViewerStore.getState().request).toBeNull();
});
