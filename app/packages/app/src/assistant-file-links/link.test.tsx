/**
 * @vitest-environment jsdom
 */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/render-with-registries";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Clipboard from "expo-clipboard";
import { useDesktopOpenTargets } from "@/workspace/desktop-open-targets";
import { AssistantMarkdownLink } from "./link";
import { AssistantFileLinkResolverProvider } from "./provider";

vi.mock("expo-clipboard", () => ({
  setStringAsync: vi.fn(async () => {}),
}));

vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: () => true,
}));
vi.mock("@/hooks/use-file-download", () => ({ useFileDownload: () => vi.fn() }));

vi.mock("@/workspace/desktop-open-targets", () => ({
  useDesktopOpenTargets: vi.fn(),
  openDesktopTarget: vi.fn(async () => {}),
}));

const useDesktopOpenTargetsMock = vi.mocked(useDesktopOpenTargets);

const ABSOLUTE_FILE_SOURCE = {
  href: "/Users/test/project/src/app.ts",
  text: "/Users/test/project/src/app.ts",
};

const LINK_STYLE = {};

function renderLink(source: typeof ABSOLUTE_FILE_SOURCE) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AssistantFileLinkResolverProvider workspaceRoot="/Users/test/project" serverId="server-1">
        <AssistantMarkdownLink source={source} style={LINK_STYLE}>
          {source.text}
        </AssistantMarkdownLink>
      </AssistantFileLinkResolverProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useDesktopOpenTargetsMock.mockReturnValue({ targets: [], isAvailable: false });
});

afterEach(cleanup);

describe("AssistantMarkdownLink context menu", () => {
  it("opens once without activating its surrounding surface", () => {
    const parent = vi.fn();
    const open = vi.fn();
    const queryClient = new QueryClient();
    render(
      <div onClick={parent}>
        <QueryClientProvider client={queryClient}>
          <AssistantFileLinkResolverProvider
            workspaceRoot="/Users/test/project"
            onOpenWorkspaceFile={open}
          >
            <AssistantMarkdownLink source={ABSOLUTE_FILE_SOURCE} style={LINK_STYLE}>
              {ABSOLUTE_FILE_SOURCE.text}
            </AssistantMarkdownLink>
          </AssistantFileLinkResolverProvider>
        </QueryClientProvider>
      </div>,
    );
    fireEvent.click(screen.getByRole("link"));
    expect(open).toHaveBeenCalledOnce();
    expect(parent).not.toHaveBeenCalled();
  });
  it("opens file actions on right click", () => {
    renderLink(ABSOLUTE_FILE_SOURCE);

    fireEvent.contextMenu(screen.getByText("/Users/test/project/src/app.ts"));

    expect(screen.getByTestId("assistant-file-link-open-file")).toBeTruthy();
    expect(screen.getByTestId("assistant-file-link-copy-path")).toBeTruthy();
  });

  it("offers Open and Copy for external links instead of a file menu", () => {
    renderLink({ href: "https://example.com/docs", text: "example.com/docs" });

    fireEvent.contextMenu(screen.getByText("example.com/docs"));

    expect(screen.queryByTestId("assistant-file-link-open-file")).toBeNull();
    expect(screen.getByTestId("assistant-external-link-open")).toBeTruthy();
    expect(screen.getByTestId("assistant-external-link-copy-link")).toBeTruthy();
  });

  it("copies an external link from the menu", () => {
    renderLink({ href: "https://example.com/docs", text: "example.com/docs" });

    fireEvent.contextMenu(screen.getByText("example.com/docs"));
    fireEvent.click(screen.getByTestId("assistant-external-link-copy-link"));

    expect(Clipboard.setStringAsync).toHaveBeenCalledWith("https://example.com/docs");
  });
});
