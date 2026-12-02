/**
 * @vitest-environment jsdom
 */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Clipboard from "expo-clipboard";
import {
  openDesktopTarget,
  useDesktopOpenTargets,
  type DesktopOpenTarget,
} from "@/workspace/desktop-open-targets";
import type { OpenFileDisposition } from "@/workspace/file-open";
import { AssistantFileLinkActionsMenu } from "./actions-menu";
import type { InlinePathTarget } from "./parse";
import { AssistantFileLinkResolverProvider } from "./provider";
import type { AssistantFileLinkSource } from "./resolver";

vi.mock("expo-clipboard", () => ({
  setStringAsync: vi.fn(async () => {}),
}));

const localDeviceState = vi.hoisted(() => ({ value: true }));
const downloads = vi.hoisted(() => ({ download: vi.fn(), scope: vi.fn() }));
vi.mock("@/hooks/use-file-download", () => ({
  useFileDownload: (scope: unknown) => {
    downloads.scope(scope);
    return downloads.download;
  },
}));

vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: () => localDeviceState.value,
}));

vi.mock("@/workspace/desktop-open-targets", () => ({
  useDesktopOpenTargets: vi.fn(),
  openDesktopTarget: vi.fn(async () => {}),
}));

// The shared menu owns labels and ordering; this test owns the handlers this component
// supplies. Rendering the shared surface would only re-test its own coverage.
vi.mock("@/components/file-actions-menu", () => ({
  FileActionsContextMenuContent: (props: {
    onOpenFile?: () => void;
    onOpenToSide?: () => void;
    onOpenWithDefault?: () => void;
    onCopyPath?: () => void;
    onCopyRelativePath?: () => void;
    onReveal?: () => void;
    onDownload?: () => void;
    revealTargetName?: string;
  }) => (
    <div>
      <button type="button" data-testid="open-file" onClick={props.onOpenFile} />
      <button type="button" data-testid="open-to-side" onClick={props.onOpenToSide} />
      <button type="button" data-testid="open-with-default" onClick={props.onOpenWithDefault} />
      <button type="button" data-testid="copy-path" onClick={props.onCopyPath} />
      <button type="button" data-testid="copy-relative-path" onClick={props.onCopyRelativePath} />
      <button type="button" data-testid="reveal" onClick={props.onReveal} />
      <span data-testid="reveal-target">{props.revealTargetName}</span>
      {props.onDownload ? (
        <button type="button" data-testid="download" onClick={props.onDownload} />
      ) : null}
    </div>
  ),
}));

const openDesktopTargetMock = vi.mocked(openDesktopTarget);
const useDesktopOpenTargetsMock = vi.mocked(useDesktopOpenTargets);

const SOURCE: AssistantFileLinkSource = { href: "src/app.ts", text: "src/app.ts" };
const TARGET: InlinePathTarget = {
  raw: "src/app.ts",
  path: "/Users/test/project/src/app.ts",
};

function desktopTarget(overrides: Partial<DesktopOpenTarget> & { id: string }): DesktopOpenTarget {
  return {
    label: overrides.id,
    kind: "editor",
    icon: { kind: "symbol", name: "application" },
    ...overrides,
  } as DesktopOpenTarget;
}

function setTargets(targets: DesktopOpenTarget[]): void {
  useDesktopOpenTargetsMock.mockReturnValue({ targets, isAvailable: true });
}

function renderMenu(input?: {
  target?: InlinePathTarget | null;
  open?: (source: AssistantFileLinkSource, disposition: OpenFileDisposition) => void;
}) {
  const open = input?.open ?? vi.fn();
  const result = render(
    <AssistantFileLinkResolverProvider workspaceRoot="/Users/test/project" serverId="server-1">
      <AssistantFileLinkActionsMenu
        source={SOURCE}
        target={input?.target === undefined ? TARGET : input.target}
        open={open}
      />
    </AssistantFileLinkResolverProvider>,
  );
  return { ...result, open };
}

beforeEach(() => {
  vi.clearAllMocks();
  localDeviceState.value = true;
  setTargets([]);
});

afterEach(cleanup);

describe("AssistantFileLinkActionsMenu", () => {
  it("downloads a chat video through the same scoped file action on a remote phone", () => {
    localDeviceState.value = false;
    const { getByTestId } = renderMenu({
      target: { raw: "output/demo.mp4", path: "/Users/test/project/output/demo.mp4" },
    });
    expect(downloads.download).not.toHaveBeenCalled();
    fireEvent.click(getByTestId("download"));
    expect(downloads.scope).toHaveBeenLastCalledWith({
      serverId: "server-1",
      workspaceRoot: "/Users/test/project",
    });
    expect(downloads.download).toHaveBeenCalledWith({
      path: "output/demo.mp4",
      fileName: "demo.mp4",
    });
    expect(openDesktopTargetMock).not.toHaveBeenCalled();
  });

  it("resolves an absolute Windows file using the existing host read gateway", () => {
    const { getByTestId } = renderMenu({
      target: { raw: "C:\\Videos\\clip.mp4", path: "C:\\Videos\\clip.mp4" },
    });
    fireEvent.click(getByTestId("download"));
    expect(downloads.scope).toHaveBeenLastCalledWith({
      serverId: "server-1",
      workspaceRoot: "C:/",
    });
    expect(downloads.download).toHaveBeenCalledWith({
      path: "C:\\Videos\\clip.mp4",
      fileName: "clip.mp4",
    });
  });

  it("opens the link with the preferred disposition and to the side", () => {
    const { getByTestId, open } = renderMenu();

    fireEvent.click(getByTestId("open-file"));
    fireEvent.click(getByTestId("open-to-side"));

    expect(open).toHaveBeenNthCalledWith(1, SOURCE, "preferred");
    expect(open).toHaveBeenNthCalledWith(2, SOURCE, "side");
  });

  it("copies the absolute and workspace-relative paths", () => {
    const { getByTestId } = renderMenu();

    fireEvent.click(getByTestId("copy-path"));
    fireEvent.click(getByTestId("copy-relative-path"));

    expect(Clipboard.setStringAsync).toHaveBeenNthCalledWith(1, "/Users/test/project/src/app.ts");
    expect(Clipboard.setStringAsync).toHaveBeenNthCalledWith(2, "src/app.ts");
  });

  it("reveals the file through the platform file manager", () => {
    setTargets([desktopTarget({ id: "explorer", label: "Explorer", kind: "file-manager" })]);
    const { getByTestId } = renderMenu();

    fireEvent.click(getByTestId("reveal"));

    expect(openDesktopTargetMock).toHaveBeenCalledWith({
      editorId: "explorer",
      workspacePath: "/Users/test/project",
      filePath: "/Users/test/project/src/app.ts",
    });
  });

  it("opens the file with the system default application", () => {
    setTargets([desktopTarget({ id: "system-default", label: "Default application" })]);
    const { getByTestId } = renderMenu();

    fireEvent.click(getByTestId("open-with-default"));

    expect(openDesktopTargetMock).toHaveBeenCalledWith({
      editorId: "system-default",
      workspacePath: "/Users/test/project",
      filePath: "/Users/test/project/src/app.ts",
    });
  });

  it("leaves desktop-only actions inert when no targets are listed", () => {
    const { getByTestId } = renderMenu();

    fireEvent.click(getByTestId("reveal"));
    fireEvent.click(getByTestId("open-with-default"));

    expect(openDesktopTargetMock).not.toHaveBeenCalled();
  });

  it("requests desktop targets when the local device owns the files", () => {
    renderMenu();

    expect(useDesktopOpenTargetsMock).toHaveBeenCalledWith({ isLocalExecution: true });
  });

  it("does not request desktop targets for a non-local device", () => {
    localDeviceState.value = false;

    renderMenu();

    expect(useDesktopOpenTargetsMock).toHaveBeenCalledWith({ isLocalExecution: false });
  });

  it("renders nothing until the link resolves to a file", () => {
    const { queryByTestId } = renderMenu({ target: null });

    expect(queryByTestId("open-file")).toBeNull();
  });
});
