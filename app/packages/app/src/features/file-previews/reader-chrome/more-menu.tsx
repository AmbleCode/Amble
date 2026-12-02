import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { useReaderChrome } from "./context";
import { ReaderIcon, iconMuted } from "./icons";
import { readerText } from "./strings";

const downloadIcon = <ReaderIcon.Download size={14} uniProps={iconMuted} />;

/**
 * One overflow menu for host-supplied actions. It lists only what exists: Download when
 * the host provides it, plus whatever the host and the reader pass in. With nothing to
 * list it renders nothing, rather than an empty menu.
 */
export function ReaderMoreMenu({ children, testID }: { children?: ReactNode; testID?: string }) {
  const { t } = useTranslation();
  const chrome = useReaderChrome();
  const hasDownload = Boolean(chrome?.onDownload);
  const extra = chrome?.extraActions;
  if (!hasDownload && !children && !extra) return null;
  return (
    <DropdownMenu>
      <ToolbarButton
        kind="menu"
        label={readerText(t, "readerChrome.more.label")}
        testID={testID ?? "reader-more"}
      >
        <ReaderIcon.More size={16} uniProps={iconMuted} />
      </ToolbarButton>
      <DropdownMenuContent align="end" minWidth={200}>
        {hasDownload ? (
          <DropdownMenuItem
            leading={downloadIcon}
            disabled={chrome?.downloadDisabled}
            onSelect={chrome?.onDownload}
            testID="reader-more-download"
          >
            {readerText(t, "readerChrome.more.download")}
          </DropdownMenuItem>
        ) : null}
        {children}
        {extra}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
