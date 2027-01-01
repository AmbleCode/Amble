// Word and PDF export of the previewed report. Adapted from the report export menu in
// Hermes Agent (MIT, Copyright (c) 2025 Nous Research); the host does the writing.
import { useCallback, useMemo, useState } from "react";
import { useWorkspace } from "@getpaseo/plugin/client";
import { useTranslation } from "react-i18next";
import FileOutput from "lucide-react-native/icons/file-output";
import { withUnistyles } from "react-native-unistyles";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { useOptionalToast } from "@/contexts/toast-api-context";
import { resolveFilePreviewReadTarget } from "@/file-explorer/preview-target";
import { useFileDownload } from "@/hooks/use-file-download";
import { useHostFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";
import type { Theme } from "@/styles/theme";
import type { TextFilePreviewProps } from "../source/panel";

const iconMuted = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const ThemedExport = withUnistyles(FileOutput);
const ThemedSpinner = withUnistyles(LoadingSpinner);

type Format = "docx" | "pdf";

export function MarkdownExportMenu({ text, params, workspaceId, host }: TextFilePreviewProps) {
  const { t } = useTranslation();
  const supported = useHostFeature(host.id, "markdownReportExport");
  const client = useSessionStore((state) => state.sessions[host.id]?.client ?? null);
  const workspaceRoot = useWorkspace(workspaceId, (workspace) => workspace.directory) ?? "";
  const target = useMemo(
    () => resolveFilePreviewReadTarget({ path: params.path, workspaceRoot }),
    [params.path, workspaceRoot],
  );
  const download = useFileDownload({
    serverId: host.id,
    workspaceId,
    workspaceRoot: target?.cwd ?? workspaceRoot,
  });
  const toast = useOptionalToast();
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (format: Format) => {
      if (!client || !target) return;
      setBusy(true);
      try {
        const result = await client.exportMarkdownReport({
          cwd: target.cwd,
          path: target.path,
          content: text,
          format,
        });
        if (result.path) {
          toast?.show(t("Saved {{path}}", { path: result.path }), { variant: "success" });
          download({ fileName: result.path.split("/").pop() ?? result.path, path: result.path });
          return;
        }
        const reasons: Record<string, string> = {
          python_missing: t("Install Python on the computer with this file to export."),
          python_docx_missing: t("Install python-docx for Python on that computer to export."),
          pypdf_missing: t("Install pypdf for Python on that computer to export a PDF."),
          libreoffice_missing: t("Install LibreOffice on that computer to export a PDF."),
        };
        const reason = reasons[result.error ?? ""] ?? result.detail;
        const code = (result.error ?? "failed").toUpperCase();
        toast?.error(`${reason ?? t("The report could not be exported.")} (REPORT_EXPORT_${code})`);
      } catch {
        toast?.error(`${t("The report could not be exported.")} (REPORT_EXPORT_FAILED)`);
      } finally {
        setBusy(false);
      }
    },
    [client, download, t, target, text, toast],
  );
  const word = useCallback(() => void run("docx"), [run]);
  const pdf = useCallback(() => void run("pdf"), [run]);

  if (!supported || !target) return null;
  return (
    <DropdownMenu>
      <ToolbarButton kind="menu" label={t("Export")} disabled={busy} testID="markdown-export">
        {busy ? (
          <ThemedSpinner size={14} uniProps={iconMuted} />
        ) : (
          <ThemedExport size={16} uniProps={iconMuted} />
        )}
      </ToolbarButton>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={word} testID="markdown-export-docx">
          {t("Word (.docx)")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={pdf} testID="markdown-export-pdf">
          PDF
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
