import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { RetainedPanel } from "@/components/retained-panel";
import { Button } from "@/components/ui/button";
import { FilePane } from "@/file-pane";
import { flushFileDraftPersistence } from "@/file-pane/editor";
import { getPanelInstanceAttributes } from "@/panels/panel-instance-attributes";
import { confirmDialog } from "@/utils/confirm-dialog";
import { DocumentSheet } from "./document-sheet";
import {
  PaneProvider,
  PaneFocusProvider,
  createPaneFocusContextValue,
  type PaneContextValue,
} from "@/panels/pane-context";
import { workspaceRef } from "@/workspace/ref";

interface EditorProps {
  serverId: string;
  projectId: string;
  cwd: string;
  path: string;
  projectName: string;
  active: boolean;
  onClose(): void;
}

const noop = () => {};

/** Reuse the complete file owner, including native editing and conflict recovery. */
export function DocumentEditorSheet({
  serverId,
  projectId,
  cwd,
  path,
  projectName,
  active,
  onClose,
}: EditorProps) {
  const { t } = useTranslation();
  const [closing, setClosing] = useState(false);
  const [failed, setFailed] = useState(false);
  const closePending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // A scoped pane identity publishes editor attributes without creating a host workspace.
  const context = useMemo<PaneContextValue>(
    () => ({
      workspace: workspaceRef(serverId, `project-documents:${projectId}:${cwd}`),
      tabId: path,
      host: "main",
      target: { kind: "file", path },
      openTab: noop,
      openPreferredTarget: noop,
      closeCurrentTab: noop,
      retargetCurrentTab: noop,
      setCurrentTabState: noop,
      openFileInWorkspace: noop,
      openImportSheet: noop,
    }),
    [serverId, projectId, cwd, path],
  );
  const location = useMemo(() => ({ path, lineStart: 1 }), [path]);
  const focus = useMemo(
    () => createPaneFocusContextValue({ isWorkspaceFocused: active, isPaneFocused: active }),
    [active],
  );
  const close = useCallback(async () => {
    if (closePending.current) return false;
    closePending.current = true;
    setClosing(true);
    setFailed(false);
    let resume: (() => void) | undefined;
    let closed = false;
    try {
      const attributes = getPanelInstanceAttributes(context);
      if (attributes.modified) {
        resume = attributes.suspendPendingSave?.();
        const confirmed = await confirmDialog({
          title: t("workspace.tabs.confirmations.unsavedTitle"),
          message: t("projectAiDocuments.unsavedMessage", {
            defaultValue:
              "These changes have not been saved to the project. Keep a local draft and close?",
          }),
          confirmLabel: t("projectAiDocuments.keepDraft", { defaultValue: "Keep draft and close" }),
          cancelLabel: t("workspace.tabs.confirmations.cancel"),
          destructive: false,
        });
        if (!confirmed || !mounted.current) return false;
      }
      await flushFileDraftPersistence();
      if (mounted.current) {
        onClose();
        closed = true;
      }
    } catch {
      if (mounted.current) setFailed(true);
    } finally {
      if (!closed) resume?.();
      closePending.current = false;
      if (mounted.current) setClosing(false);
    }
    return closed;
  }, [context, onClose, t]);
  const requestClose = useCallback(() => {
    void close();
  }, [close]);
  const header = useMemo(
    () => ({
      title: path,
      titleNumberOfLines: 2,
      subtitle: <Text style={styles.context}>{projectName}</Text>,
    }),
    [path, projectName],
  );
  return (
    <DocumentSheet
      onClose={close}
      header={header}
      active={active}
      footer={
        <>
          {failed ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {t("projectAiDocuments.draftFailed", {
                defaultValue:
                  "Could not preserve your draft. Keep this document open and try closing again. (FILE_DRAFT_STORAGE_FAILED)",
              })}
            </Text>
          ) : null}
          <Button variant="secondary" onPress={requestClose} disabled={closing}>
            {t("common.actions.close", { defaultValue: "Close" })}
          </Button>
        </>
      }
    >
      <PaneProvider value={context}>
        <PaneFocusProvider value={focus}>
          <RetainedPanel active={active}>
            <FilePane
              serverId={serverId}
              workspaceRoot={cwd}
              location={location}
              navigationRevision={0}
            />
          </RetainedPanel>
        </PaneFocusProvider>
      </PaneProvider>
    </DocumentSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  context: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
