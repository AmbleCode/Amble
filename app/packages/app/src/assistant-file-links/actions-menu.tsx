import { useCallback, useMemo, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import { FileActionsContextMenuContent } from "@/components/file-actions-menu";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { useFileDownload } from "@/hooks/use-file-download";
import { resolveFilePreviewReadTarget } from "@/file-explorer/preview-target";
import type { OpenFileDisposition } from "@/workspace/file-open";
import { resolveWorkspaceFilePaths } from "@/workspace/file-open";
import { openDesktopTarget, useDesktopOpenTargets } from "@/workspace/desktop-open-targets";
import { useAssistantFileLinkResolverContext } from "./provider";
import type { InlinePathTarget } from "./parse";
import type { AssistantFileLinkSource } from "./resolver";

/**
 * The desktop editor target whose launch delegates to the OS default handler. It is
 * registered by the desktop host (packages/desktop editor-targets) and listed like any
 * other target, so the menu only offers it when the desktop bridge and a local host are
 * both available.
 */
const SYSTEM_DEFAULT_TARGET_ID = "system-default";

const MENU_TEST_ID_PREFIX = "assistant-file-link";

interface AssistantFileLinkActionsMenuProps {
  source: AssistantFileLinkSource;
  target: InlinePathTarget | null;
  open: (source: AssistantFileLinkSource, disposition: OpenFileDisposition) => void;
}

/**
 * File actions for an assistant file link. Shares availability, ordering and chrome with
 * the file explorer / git diff menus through `FileActionsContextMenuContent`; this
 * component only resolves the link's path and supplies the handlers.
 */
export function AssistantFileLinkActionsMenu({
  source,
  target,
  open,
}: AssistantFileLinkActionsMenuProps): ReactElement | null {
  const { t } = useTranslation();
  const { configRef } = useAssistantFileLinkResolverContext();
  const workspaceRoot = configRef.current.workspaceRoot;
  const serverId = configRef.current.serverId;
  const toast = configRef.current.toast;
  const isLocalDaemon = useIsLocalDaemon(serverId ?? "");
  const { targets } = useDesktopOpenTargets({ isLocalExecution: isLocalDaemon });
  const fileManagerTarget = targets.find((candidate) => candidate.kind === "file-manager");
  const defaultApplicationTarget = targets.find(
    (candidate) => candidate.id === SYSTEM_DEFAULT_TARGET_ID,
  );

  const resolved = useMemo(
    () =>
      target
        ? resolveWorkspaceFilePaths({ path: target.path, workspaceRoot: workspaceRoot ?? "" })
        : null,
    [target, workspaceRoot],
  );
  const downloadTarget = useMemo(
    () => (target ? resolveFilePreviewReadTarget({ path: target.path, workspaceRoot }) : null),
    [target, workspaceRoot],
  );
  const downloadFile = useFileDownload({
    serverId: serverId ?? "",
    workspaceRoot: downloadTarget?.cwd ?? "",
  });
  const handleDownload = useCallback(() => {
    if (!serverId || !downloadTarget) return;
    downloadFile({
      path: downloadTarget.path,
      fileName: target?.path.split(/[\\/]/).pop() || "download",
    });
  }, [downloadFile, downloadTarget, serverId, target]);

  const openInDesktopTarget = useCallback(
    (editorId: string) => {
      if (!resolved?.absolutePath || !workspaceRoot) {
        return;
      }
      void openDesktopTarget({
        editorId,
        workspacePath: workspaceRoot,
        filePath: resolved.absolutePath,
      }).catch((error: unknown) => {
        console.warn("[assistant-file-link] desktop open failed", error);
        const message =
          error instanceof Error ? error.message : t("workspace.git.openInEditor.failedOpen");
        toast?.show(
          editorId === SYSTEM_DEFAULT_TARGET_ID
            ? `${t("workspace.fileActions.openInDefaultAppFailed")} (DESKTOP_OPEN_FAILED)`
            : message,
          { variant: "error" },
        );
      });
    },
    [resolved, workspaceRoot, t, toast],
  );

  const handleOpen = useCallback(() => open(source, "preferred"), [open, source]);
  const handleOpenToSide = useCallback(() => open(source, "side"), [open, source]);
  const handleOpenWithDefault = useCallback(() => {
    if (defaultApplicationTarget) {
      openInDesktopTarget(defaultApplicationTarget.id);
    }
  }, [defaultApplicationTarget, openInDesktopTarget]);
  const handleReveal = useCallback(() => {
    if (fileManagerTarget) {
      openInDesktopTarget(fileManagerTarget.id);
    }
  }, [fileManagerTarget, openInDesktopTarget]);
  const handleCopyPath = useCallback(() => {
    const value = resolved?.absolutePath ?? target?.path;
    if (value) {
      void Clipboard.setStringAsync(value);
    }
  }, [resolved, target]);
  const handleCopyRelativePath = useCallback(() => {
    const value = resolved?.relativePath ?? target?.path;
    if (value) {
      void Clipboard.setStringAsync(value);
    }
  }, [resolved, target]);

  if (!target) {
    return null;
  }

  return (
    <FileActionsContextMenuContent
      fileKind="file"
      onOpenFile={handleOpen}
      onOpenToSide={handleOpenToSide}
      onOpenWithDefault={
        defaultApplicationTarget && resolved?.absolutePath ? handleOpenWithDefault : undefined
      }
      onCopyPath={handleCopyPath}
      onCopyRelativePath={handleCopyRelativePath}
      onDownload={serverId && downloadTarget ? handleDownload : undefined}
      onReveal={fileManagerTarget && resolved?.absolutePath ? handleReveal : undefined}
      revealTargetName={fileManagerTarget?.label}
      testIDPrefix={MENU_TEST_ID_PREFIX}
    />
  );
}
