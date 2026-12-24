/**
 * @vitest-environment jsdom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/render-with-registries";
import React, { useCallback } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Clipboard from "expo-clipboard";
import { openExternalUrl } from "@/utils/open-external-url";
import { LinkifiedText } from "./linkified-text";
import type { InlinePathTarget } from "./parse";
import { AssistantFileLinkResolverProvider } from "./provider";
import type { OpenFileDisposition } from "@/workspace/file-open";

vi.mock("@/utils/open-external-url", () => ({
  openExternalUrl: vi.fn(async () => {}),
}));

vi.mock("expo-clipboard", () => ({
  setStringAsync: vi.fn(async () => {}),
}));
vi.mock("@/hooks/use-file-download", () => ({ useFileDownload: () => vi.fn() }));
vi.mock("@/hooks/use-is-local-daemon", () => ({ useIsLocalDaemon: () => false }));
vi.mock("@/workspace/desktop-open-targets", () => ({
  useDesktopOpenTargets: () => ({ targets: [], isAvailable: false }),
  openDesktopTarget: vi.fn(),
}));

const openExternalUrlMock = vi.mocked(openExternalUrl);

// Prompt links share the same right-click menu as ordinary chat links.
function pressWithPoint(element: Element, x = 12, y = 24): void {
  fireEvent.contextMenu(element, { clientX: x, clientY: y });
}

interface OpenedFile {
  target: InlinePathTarget;
  disposition: OpenFileDisposition;
}

function renderLinkifiedText(
  text: string,
  openedFiles: OpenedFile[] = [],
  openUrlInApp?: (url: string) => void,
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  function Wrapper() {
    const openWorkspaceFile = useCallback(
      (target: InlinePathTarget, disposition: OpenFileDisposition) => {
        openedFiles.push({ target, disposition });
      },
      [],
    );

    return (
      <QueryClientProvider client={queryClient}>
        <AssistantFileLinkResolverProvider
          serverId="server-1"
          workspaceRoot="/Users/test/project"
          onOpenWorkspaceFile={openWorkspaceFile}
          openUrlInApp={openUrlInApp}
        >
          <LinkifiedText text={text} />
        </AssistantFileLinkResolverProvider>
      </QueryClientProvider>
    );
  }

  return render(<Wrapper />);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("LinkifiedText", () => {
  it("opens a URL externally on press when the in-app browser is unavailable", async () => {
    renderLinkifiedText("Enable it at https://example.com/console, then retry.");

    fireEvent.click(screen.getByText("https://example.com/console"));

    await waitFor(() => {
      expect(openExternalUrlMock).toHaveBeenCalledWith("https://example.com/console");
    });
    expect(screen.queryByTestId("assistant-external-link-menu")).toBeNull();
  });

  it("offers in-app and default browser choices when the in-app browser is available", async () => {
    const openUrlInApp = vi.fn();
    renderLinkifiedText("Enable it at https://example.com/console, then retry.", [], openUrlInApp);

    pressWithPoint(screen.getByText("https://example.com/console"));

    expect(screen.getByTestId("assistant-external-link-open-in-app")).toBeTruthy();
    expect(screen.getByTestId("assistant-external-link-open-in-default-browser")).toBeTruthy();
    expect(openExternalUrlMock).not.toHaveBeenCalled();
    expect(openUrlInApp).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("assistant-external-link-open-in-app"));

    await waitFor(() => {
      expect(openUrlInApp).toHaveBeenCalledWith("https://example.com/console");
    });
    expect(openExternalUrlMock).not.toHaveBeenCalled();
  });

  it("opens the default browser from the URL menu", async () => {
    const openUrlInApp = vi.fn();
    renderLinkifiedText("Enable it at https://example.com/console.", [], openUrlInApp);

    pressWithPoint(screen.getByText("https://example.com/console"));
    fireEvent.click(screen.getByTestId("assistant-external-link-open-in-default-browser"));

    await waitFor(() => {
      expect(openExternalUrlMock).toHaveBeenCalledWith("https://example.com/console");
    });
    expect(openUrlInApp).not.toHaveBeenCalled();
  });

  it("copies the URL from the menu", async () => {
    const openUrlInApp = vi.fn();
    renderLinkifiedText("Enable it at https://example.com/console.", [], openUrlInApp);

    pressWithPoint(screen.getByText("https://example.com/console"));
    fireEvent.click(screen.getByTestId("assistant-external-link-copy-link"));

    await waitFor(() => {
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith("https://example.com/console");
    });
    expect(openExternalUrlMock).not.toHaveBeenCalled();
  });

  it("opens a workspace file on press", async () => {
    const openedFiles: OpenedFile[] = [];
    renderLinkifiedText("See /Users/test/project/src/app.ts:12 for details.", openedFiles);

    fireEvent.click(screen.getByText("/Users/test/project/src/app.ts:12"));

    await waitFor(() => {
      expect(openedFiles).toEqual([
        {
          target: {
            raw: "/Users/test/project/src/app.ts:12",
            path: "/Users/test/project/src/app.ts",
            lineStart: 12,
            lineEnd: undefined,
          },
          disposition: "preferred",
        },
      ]);
    });
  });

  it("renders plain text without links", () => {
    renderLinkifiedText("No links here.");

    expect(screen.getByText("No links here.")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
