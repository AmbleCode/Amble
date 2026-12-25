// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { oauthMenuItems, oauthNote, type McpOauthRowControls } from "./tools-oauth";
import { useCallback, useMemo, useState } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Check from "lucide-react-native/icons/check";
import Globe from "lucide-react-native/icons/globe";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import Terminal from "lucide-react-native/icons/terminal";
import X from "lucide-react-native/icons/x";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";

import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SettingsCard } from "@/components/settings";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { matchesCatalogSearch } from "@/features/mcp/tools-catalog";

import { mcpRowSupportNote, mcpSupportNoteClauses, type McpSupportSummary } from "./support";
import { transportIconName } from "./icons";

/**
 * Presentational owner for the Tools destination. It takes resolved data and callbacks
 * so every state can be rendered and reviewed without a host connection, and the
 * container keeps only data loading and writes.
 */

export type McpToolsListState =
  | { kind: "denied" }
  | { kind: "olderHost" }
  | { kind: "loading" }
  | { kind: "error"; diagnostic: string }
  | { kind: "offline" }
  | { kind: "ready"; servers: McpServerSummary[] };

export interface McpToolsListProps {
  computerName: string;
  state: McpToolsListState;
  support: McpSupportSummary;
  canManage: boolean;
  onAdd(): void;
  onPaste(): void;
  onRetry(): void;
  onEdit(server: McpServerSummary): void;
  onDuplicate(server: McpServerSummary): void;
  onRemove(server: McpServerSummary): void;
  /** Present only when the host can sign in to remote servers (ADR-0150). */
  oauth?: McpOauthRowControls;
  /** The surrounding drawer supplies its introduction, Add menu and query. */
  embedded?: boolean;
  query?: string;
}

const ThemedTerminal = withUnistyles(Terminal);
const ThemedGlobe = withUnistyles(Globe);
const ThemedMore = withUnistyles(MoreHorizontal);
const ThemedCheck = withUnistyles(Check);
const ThemedCross = withUnistyles(X);
const iconColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const accentIconColor = (theme: Theme) => ({ color: theme.colors.accent });

function summarizeToolFilter(
  filter: NonNullable<McpServerSummary["toolFilter"]>,
  t: (key: string, values?: Record<string, string>) => string,
): string | null {
  const parts: string[] = [];
  if (filter.include?.length) {
    const shown = filter.include.slice(0, 3).join(", ");
    const more = filter.include.length > 3 ? ` +${filter.include.length - 3}` : "";
    parts.push(
      t("settings.aiAgents.tools.row.toolFilterInclude", {
        defaultValue: "Only {{tools}}",
        tools: `${shown}${more}`,
      }),
    );
  }
  if (filter.exclude?.length) {
    const shown = filter.exclude.slice(0, 3).join(", ");
    const more = filter.exclude.length > 3 ? ` +${filter.exclude.length - 3}` : "";
    parts.push(
      t("settings.aiAgents.tools.row.toolFilterExclude", {
        defaultValue: "Excludes {{tools}}",
        tools: `${shown}${more}`,
      }),
    );
  }
  return parts.length > 0
    ? t("settings.aiAgents.tools.row.toolFilter", {
        defaultValue: "Tools: {{filter}}",
        filter: parts.join("; "),
      })
    : null;
}

/**
 * Row structure follows the canonical hover pattern: a plain outer View is the hover
 * target and a separate inner Pressable handles the press, so the row's own menu cannot
 * fight the row for hover state. The menu is always visible rather than revealed on
 * hover, which is also why nothing shifts when a pointer crosses the row.
 */
function ToolRow({
  server,
  canManage,
  onEdit,
  onDuplicate,
  onRemove,
  oauth,
}: {
  server: McpServerSummary;
  canManage: boolean;
  onEdit(server: McpServerSummary): void;
  onDuplicate(server: McpServerSummary): void;
  onRemove(server: McpServerSummary): void;
  oauth?: McpOauthRowControls;
}) {
  const { t } = useTranslation();
  const [hovered, setHovered] = useState(false);
  const rowNote = mcpRowSupportNote(server);
  const enter = useCallback(() => setHovered(true), []);
  const leave = useCallback(() => setHovered(false), []);
  const edit = useCallback(() => onEdit(server), [onEdit, server]);
  const duplicate = useCallback(() => onDuplicate(server), [onDuplicate, server]);
  const remove = useCallback(() => onRemove(server), [onRemove, server]);
  const signIn = useCallback(() => oauth?.onSignIn(server), [oauth, server]);
  const signOut = useCallback(() => oauth?.onSignOut(server), [oauth, server]);
  const oauthText = oauthNote(t, server, oauth);
  const toolFilterText = server.toolFilter ? summarizeToolFilter(server.toolFilter, t) : null;
  const rowStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      styles.row,
      hovered && styles.rowHovered,
      pressed && styles.rowPressed,
    ],
    [hovered],
  );

  return (
    <View style={styles.rowHoverTarget} onPointerEnter={enter} onPointerLeave={leave}>
      <Pressable
        style={rowStyle}
        disabled={!canManage}
        accessibilityRole="button"
        accessibilityLabel={
          canManage ? t("settings.aiAgents.tools.row.actions", { name: server.name }) : server.name
        }
        testID={`mcp-tools-row-open-${server.name}`}
        onPress={edit}
      >
        <View
          style={styles.rowIcon}
          testID={`mcp-tools-row-icon-${server.name}`}
          // The chosen glyph is named in the testID so a test can assert the mapping even
          // where the project's svg stub draws nothing.
          accessibilityLabel={transportIconName(server.transport)}
        >
          {transportIconName(server.transport) === "terminal" ? (
            <ThemedTerminal size={ICON_SIZE.md} uniProps={iconColor} />
          ) : (
            <ThemedGlobe size={ICON_SIZE.md} uniProps={iconColor} />
          )}
        </View>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {server.name}
          </Text>
          <Text style={styles.rowSubtitle} numberOfLines={2}>
            {server.transport === "stdio"
              ? t("settings.aiAgents.tools.row.localSubtitle", { command: server.command ?? "" })
              : t("settings.aiAgents.tools.row.remoteSubtitle", { host: server.host ?? "" })}
          </Text>
          {rowNote ? (
            <Text style={styles.rowNote} testID={`mcp-tools-row-note-${server.name}`}>
              {t(rowNote)}
            </Text>
          ) : null}
          {toolFilterText ? (
            <Text style={styles.rowNote} testID={`mcp-tools-row-filter-${server.name}`}>
              {toolFilterText}
            </Text>
          ) : null}
          {oauthText ? (
            <Text style={styles.rowNote} testID={`mcp-tools-row-oauth-${server.name}`}>
              {oauthText}
            </Text>
          ) : null}
        </View>
        {canManage ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              testID={`mcp-tools-row-menu-${server.name}`}
              accessibilityLabel={t("settings.aiAgents.tools.row.actions", { name: server.name })}
              // Kept mounted and visible: a hover-revealed trigger changes the row's
              // hit area, and this menu is a primary action, not a hint.
              style={styles.rowMenuTrigger}
            >
              <ThemedMore size={ICON_SIZE.md} uniProps={iconColor} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" testID={`mcp-tools-row-menu-content-${server.name}`}>
              <DropdownMenuItem testID={`mcp-tools-row-edit-${server.name}`} onSelect={edit}>
                {t("settings.aiAgents.tools.row.edit")}
              </DropdownMenuItem>
              <DropdownMenuItem
                testID={`mcp-tools-row-duplicate-${server.name}`}
                onSelect={duplicate}
              >
                {t("settings.aiAgents.tools.row.duplicate")}
              </DropdownMenuItem>
              {oauthMenuItems({ t, server, oauth, signIn, signOut })}
              <DropdownMenuItem testID={`mcp-tools-row-remove-${server.name}`} onSelect={remove}>
                {t("settings.aiAgents.tools.row.remove")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </Pressable>
    </View>
  );
}

export function McpToolsIntroduction({
  computerName,
  support,
}: {
  computerName: string;
  support: McpSupportSummary;
}) {
  const { t } = useTranslation();
  const supportClauses = useMemo(() => mcpSupportNoteClauses(support), [support]);
  return (
    <View style={styles.container}>
      <Text style={styles.subtitle} testID="mcp-tools-subtitle">
        {t("settings.aiAgents.tools.subtitle", { computer: computerName })}
      </Text>
      <Text style={styles.applies} testID="mcp-tools-applies">
        {t("settings.aiAgents.tools.appliesAfterSave")}
      </Text>
      {supportClauses.length > 0 ? (
        <Text style={styles.supportNote} testID="mcp-tools-support-note">
          {supportClauses.map(({ key, values }) => t(key, values)).join(" ")}
        </Text>
      ) : null}
    </View>
  );
}

export function McpToolsList({
  computerName,
  state,
  support,
  canManage,
  onAdd,
  onPaste,
  onRetry,
  onEdit,
  onDuplicate,
  onRemove,
  oauth,
  embedded = false,
  query = "",
}: McpToolsListProps) {
  const { t } = useTranslation();
  const headerActions = useMemo(() => {
    if (!canManage || embedded) return null;
    return (
      <View style={styles.headerActions}>
        <Button
          size="sm"
          variant="default"
          onPress={onAdd}
          testID="mcp-tools-add"
          accessibilityLabel={t("settings.aiAgents.tools.addAria")}
        >
          {t("settings.aiAgents.tools.add")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            testID="mcp-tools-menu"
            accessibilityLabel={t("settings.aiAgents.tools.pasteAConfig")}
            style={styles.rowMenuTrigger}
          >
            <ThemedMore size={ICON_SIZE.md} uniProps={iconColor} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" testID="mcp-tools-menu-content">
            <DropdownMenuItem testID="mcp-tools-menu-paste" onSelect={onPaste}>
              {t("settings.aiAgents.tools.pasteAConfig")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </View>
    );
  }, [canManage, embedded, onAdd, onPaste, t]);

  if (state.kind === "olderHost") {
    // The root testID is present in every state so a caller can measure the surface
    // without knowing which branch rendered.
    return (
      <View style={styles.container} testID="mcp-tools-list-root">
        <SettingsCard>
          <Text style={styles.notice} testID="mcp-tools-older-host">
            {t("settings.aiAgents.tools.olderHost", { computer: computerName })}
          </Text>
        </SettingsCard>
      </View>
    );
  }

  const allServers = state.kind === "ready" ? state.servers : [];
  const servers = allServers.filter((server) =>
    matchesCatalogSearch(query, [server.name, server.host, server.command, server.transport]),
  );

  return (
    <View style={styles.container} testID="mcp-tools-list-root">
      {!embedded ? <McpToolsIntroduction computerName={computerName} support={support} /> : null}

      {!canManage ? (
        <Text style={styles.notice} testID="mcp-tools-read-only">
          {t("settings.aiAgents.tools.readOnly")}
        </Text>
      ) : null}

      {state.kind === "error" ? (
        <Alert
          variant="error"
          title={t("settings.aiAgents.tools.loadError", { diagnostic: state.diagnostic })}
          testID="mcp-tools-error"
        >
          <Button size="sm" variant="ghost" onPress={onRetry} testID="mcp-tools-retry">
            {t("settings.aiAgents.tools.retry")}
          </Button>
        </Alert>
      ) : null}

      {state.kind === "offline" ? (
        <Text style={styles.notice} testID="mcp-tools-offline">
          {t("settings.aiAgents.tools.offline")}
        </Text>
      ) : null}

      {state.kind === "loading" ? (
        <View
          style={styles.skeletonGroup}
          testID="mcp-tools-loading"
          accessibilityLabel={t("settings.aiAgents.tools.loading")}
        >
          <View style={styles.skeletonRow} />
          <View style={styles.skeletonRow} />
        </View>
      ) : null}

      {state.kind === "ready" && allServers.length === 0 && !query.trim() ? (
        <View style={styles.empty} testID="mcp-tools-empty">
          <Text style={styles.emptyTitle}>{t("settings.aiAgents.tools.empty.title")}</Text>
          <Text style={styles.emptyBody}>{t("settings.aiAgents.tools.empty.body")}</Text>
          {canManage && !embedded ? (
            <View style={styles.emptyActions}>
              <Button
                size="sm"
                variant="default"
                onPress={onAdd}
                testID="mcp-tools-empty-add"
                accessibilityLabel={t("settings.aiAgents.tools.addAria")}
              >
                {t("settings.aiAgents.tools.add")}
              </Button>
              <Button size="sm" variant="ghost" onPress={onPaste} testID="mcp-tools-empty-paste">
                {t("settings.aiAgents.tools.pasteAConfig")}
              </Button>
            </View>
          ) : null}
        </View>
      ) : null}

      {servers.length > 0 ? (
        <SettingsSection
          title={
            embedded
              ? t("settings.aiAgents.tools.savedCount", {
                  defaultValue: "Saved MCP servers · {{count}}",
                  count: allServers.length,
                })
              : t("settings.aiAgents.tools.count", { count: allServers.length })
          }
          testID="mcp-tools-list-heading"
          trailing={headerActions}
        >
          <View testID="mcp-tools-list">
            {servers.map((server, index) => (
              <View
                key={server.name}
                style={[styles.rowSlot, index > 0 && styles.rowSlotDivided]}
                testID={`mcp-tools-row-${server.name}`}
              >
                <ToolRow
                  server={server}
                  canManage={canManage}
                  onEdit={onEdit}
                  onDuplicate={onDuplicate}
                  onRemove={onRemove}
                  oauth={oauth}
                />
              </View>
            ))}
          </View>
        </SettingsSection>
      ) : null}
    </View>
  );
}

/** Shared by the paste preview so ✓/✕ mean the same thing in both places. */
export function StatusGlyph({ ok }: { ok: boolean }) {
  return (
    <View style={styles.statusGlyph} testID={ok ? "status-ok" : "status-error"}>
      {ok ? (
        <ThemedCheck size={ICON_SIZE.sm} uniProps={accentIconColor} />
      ) : (
        <ThemedCross size={ICON_SIZE.sm} uniProps={errorIconColor} />
      )}
    </View>
  );
}

const errorIconColor = (theme: Theme) => ({ color: theme.colors.destructive });

const styles = StyleSheet.create((theme: Theme) => ({
  container: {
    gap: theme.spacing[2],
  },
  subtitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  applies: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  supportNote: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    marginBottom: theme.spacing[2],
  },
  notice: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  rowSlot: {
    minHeight: 60,
  },
  rowSlotDivided: {
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  rowHoverTarget: {
    position: "relative",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    minHeight: 60,
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
  },
  rowHovered: {
    backgroundColor: theme.colors.surface2,
  },
  rowPressed: {
    opacity: 0.7,
  },
  rowIcon: {
    width: ICON_SIZE.md,
    alignItems: "center",
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  rowSubtitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  rowNote: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  rowMenuTrigger: {
    minWidth: 32,
    minHeight: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  statusGlyph: {
    paddingTop: 2,
  },
  empty: {
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[8],
  },
  emptyTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  emptyBody: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
    maxWidth: 440,
  },
  emptyActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    marginTop: theme.spacing[2],
  },
  skeletonGroup: {
    gap: theme.spacing[2],
  },
  skeletonRow: {
    height: 60,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
}));
