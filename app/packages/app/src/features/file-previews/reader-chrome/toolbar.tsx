import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { PaneContentToolbar, ToolbarControls } from "@/components/ui/pane-content-toolbar";
import { StatusBadge } from "@/components/ui/status-badge";
import { WORKSPACE_SECONDARY_HEADER_HEIGHT } from "@/constants/layout";
import { useReaderChrome } from "./context";
import type { ReaderFidelityKind } from "./fidelity";
import { ReaderFidelityChip, ReaderFidelityNotice } from "./fidelity-chip";
import { ReaderMoreMenu } from "./more-menu";
import { readerText } from "./strings";

/**
 * The single reader toolbar row: what this is (format, fidelity, size) on the left, the
 * reader's tools, the host's mode switch and the More menu on the right. It replaces the
 * pane's size row, the reader's own header row and the bottom Download row.
 */
export function ReaderToolbar({
  format,
  fidelity,
  tools,
  more,
  testID,
}: {
  format?: string;
  fidelity?: ReactNode;
  /** Reader tools: find, text size, copy and similar. */
  tools?: ReactNode;
  /** Reader-specific menu items appended to More. */
  more?: ReactNode;
  testID?: string;
}) {
  const { t } = useTranslation();
  const chrome = useReaderChrome();
  return (
    <PaneContentToolbar style={styles.toolbar} testID={testID ?? "reader-toolbar"}>
      <View
        style={styles.row}
        accessibilityRole="toolbar"
        accessibilityLabel={readerText(t, "readerChrome.toolbar.label")}
      >
        <View style={styles.identity}>
          {format ? <StatusBadge label={format} size="xs" /> : null}
          {fidelity}
          {chrome?.sizeLabel ? (
            <Text style={styles.metadata} numberOfLines={1}>
              {chrome.sizeLabel}
            </Text>
          ) : null}
        </View>
        <ToolbarControls style={styles.tools}>
          {tools}
          {chrome?.modeControl}
          <ReaderMoreMenu>{more}</ReaderMoreMenu>
        </ToolbarControls>
      </View>
    </PaneContentToolbar>
  );
}

/**
 * Toolbar plus its fidelity notice, with the disclosure state kept in this instance so it
 * lives and ends with the reader. The notice is a sibling below the toolbar: opening it
 * never remounts the content.
 */
export function ReaderHeader({
  format,
  fidelityKind,
  fidelityDetails,
  disclosure,
  tools,
  more,
}: {
  format?: string;
  fidelityKind?: ReaderFidelityKind;
  /** Exact decoder limitations; when absent the chip is a label with no disclosure. */
  fidelityDetails?: string | readonly string[];
  /**
   * Owner-held disclosure state. Pass it when the reader can hide and show (the header may
   * unmount) and the open notice must survive; otherwise the header keeps its own state.
   */
  disclosure?: { expanded: boolean; onToggle: () => void };
  tools?: ReactNode;
  more?: ReactNode;
}) {
  const [ownExpanded, setOwnExpanded] = useState(false);
  const ownToggle = useCallback(() => setOwnExpanded((value) => !value), []);
  const expanded = disclosure ? disclosure.expanded : ownExpanded;
  const toggle = disclosure ? disclosure.onToggle : ownToggle;
  const hasDetails = Boolean(fidelityDetails && fidelityDetails.length);
  const chip = useMemo(
    () =>
      fidelityKind ? (
        <ReaderFidelityChip
          kind={fidelityKind}
          expanded={expanded}
          onToggle={toggle}
          hasDetails={hasDetails}
        />
      ) : null,
    [fidelityKind, expanded, toggle, hasDetails],
  );
  return (
    <View style={styles.header}>
      <ReaderToolbar format={format} tools={tools} more={more} fidelity={chip} />
      {fidelityKind && hasDetails && expanded ? (
        <View style={styles.notice}>
          <ReaderFidelityNotice kind={fidelityKind} details={fidelityDetails ?? []} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  header: { flexShrink: 0 },
  toolbar: { height: "auto", minHeight: WORKSPACE_SECONDARY_HEADER_HEIGHT },
  row: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    minWidth: 0,
    paddingVertical: theme.spacing[1],
  },
  identity: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "auto",
    minWidth: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  tools: { flexShrink: 1, flexWrap: "wrap", minWidth: 0 },
  metadata: { color: theme.colors.foregroundExtraMuted, fontSize: theme.fontSize.sm },
  notice: {
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
}));
