import { useCallback, useEffect, useRef, useState } from "react";
import type { View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import { useToast } from "@/contexts/toast-context";
import type { LocalFileImportOptions } from "./use-local-file-import";

import { importDroppedFiles } from "./import-files";

export function importDropDirectory(
  target: EventTarget | null,
  root: HTMLElement,
  fallback: string,
): string {
  const folder = target instanceof Element ? target.closest("[data-import-directory]") : null;
  return folder && root.contains(folder)
    ? (folder.getAttribute("data-import-directory") ?? fallback)
    : fallback;
}

export function useLocalFileImport(options: LocalFileImportOptions) {
  const { enabled, serverId, workspaceRoot, directory, refresh } = options;
  const { t } = useTranslation();
  const toast = useToast();
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [feedbackState, setFeedbackState] = useState<{ scope: string; text: string | null } | null>(
    null,
  );
  const scope = `${serverId}:${workspaceRoot}`;
  const busy = useRef(false);
  const ref = useCallback(
    (node: View | null) => setElement(node as unknown as HTMLElement | null),
    [],
  );

  useEffect(() => {
    if (!element) return;
    let active = true;
    const setFeedback = (text: string | null) => setFeedbackState({ scope, text });
    const text = (key: string, values?: Record<string, unknown>) =>
      t(`workspaceChrome.workspace.fileExplorer.import.${key}`, values);
    const hasFiles = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes("Files");
    function dragOver(event: DragEvent) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer)
        event.dataTransfer.dropEffect = enabled && !busy.current ? "copy" : "none";
      if (enabled && !busy.current)
        setFeedback(
          text("drop", { directory: importDropDirectory(event.target, element!, directory) }),
        );
    }
    function leave(event: DragEvent) {
      if (
        !busy.current &&
        !(event.relatedTarget instanceof Node && element!.contains(event.relatedTarget))
      )
        setFeedback(null);
    }
    async function drop(event: DragEvent) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      setFeedback(null);
      if (!enabled || busy.current) return;
      const client = useSessionStore.getState().sessions[serverId]?.client;
      if (!client) return;
      const destination = importDropDirectory(event.target, element!, directory);
      const files = Array.from(event.dataTransfer?.files ?? []);
      const items = Array.from(event.dataTransfer?.items ?? []);
      if (items.some((item) => item.webkitGetAsEntry?.()?.isDirectory)) {
        toast.error(text("foldersUnsupported"));
        return;
      }
      busy.current = true;
      let imported = 0;
      let failed = 0;
      try {
        const result = await importDroppedFiles(
          files,
          { client, workspaceRoot, directory: destination },
          {
            isActive: () => active,
            progress: (name) => setFeedback(text("progress", { name })),
            confirmReplacement: (path) =>
              confirmDialog({
                title: text("replaceTitle"),
                message: text("replaceMessage", { path }),
                confirmLabel: text("replace"),
                destructive: true,
              }),
            failure: (name, code) =>
              toast.error(
                text(code === "FILE_IMPORT_TOO_LARGE" ? "tooLarge" : "failed", { name, code }),
              ),
          },
        );
        imported = result.imported;
        failed = result.failed;
        if (active && imported) {
          await refresh(destination);
          if (active) setFeedback(text("complete", { count: imported, failed }));
        }
      } finally {
        busy.current = false;
        if (active && !imported) setFeedback(null);
      }
    }
    const handleDrop = (event: DragEvent) => {
      void drop(event).catch(() => {
        if (active) {
          setFeedback(null);
          toast.error(text("refreshFailed"));
        }
      });
    };
    element.addEventListener("dragover", dragOver);
    element.addEventListener("dragleave", leave);
    element.addEventListener("drop", handleDrop);
    return () => {
      active = false;
      element.removeEventListener("dragover", dragOver);
      element.removeEventListener("dragleave", leave);
      element.removeEventListener("drop", handleDrop);
    };
  }, [directory, element, enabled, refresh, scope, serverId, t, toast, workspaceRoot]);
  return { ref, feedback: feedbackState?.scope === scope ? feedbackState.text : null };
}
