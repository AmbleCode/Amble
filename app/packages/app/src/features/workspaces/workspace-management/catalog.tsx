import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { Button } from "@/components/ui/button";
import { createControlGeometry } from "@/components/ui/control-geometry";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SelectField } from "@/components/ui/select-field";
import { ToolsCatalogDrawer, matchesCatalogSearch } from "@/features/mcp/tools-catalog";
import { getHostRuntimeStore, useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import type { WorkspaceTool } from "./availability";
import {
  WORKSPACE_TOOL_CATALOG,
  workspaceCatalogChoices,
  workspaceToolNotice,
} from "./catalog-model";
import { WorkspaceToolsPanel, type WorkspaceToolIntent } from "./panel";

type WorkspaceChoice = ReturnType<typeof workspaceCatalogChoices>[number];
type WorkspaceToolInfo = Parameters<typeof workspaceToolNotice>[1];
type CatalogRow = (typeof WORKSPACE_TOOL_CATALOG)[number];
type OpenWorkspaceTool = (tool: WorkspaceTool, add?: boolean) => void;
const ADD_CHOICES = [
  { tool: "environments", label: "Environment recipe\u2026" },
  { tool: "board", label: "Board column\u2026" },
] as const;

function useWorkspaceCatalogScope(serverId: string, selectedId: string | undefined) {
  const connected = useHostRuntimeIsConnected(serverId);
  const hosts = useHosts();
  const session = useSessionStore((state) => state.sessions[serverId]);
  const info = session?.serverInfo;
  const choices = useMemo(
    () =>
      workspaceCatalogChoices(
        session?.workspaces.values() ?? [],
        new Set(session?.projects.keys() ?? []),
      ),
    [session?.workspaces, session?.projects],
  );
  return {
    connected,
    choices,
    info,
    canRead: info?.permissions?.includes("workspace.read") === true,
    selected: choices.find((choice) => choice.id === selectedId),
    computerName:
      hosts.find((host) => host.serverId === serverId)?.label ||
      info?.hostname ||
      "Selected computer",
  };
}

/** Composes the common retained feature owners shared by Settings and host routes. */
export function WorkspaceToolsCatalog({ serverId }: { serverId: string }) {
  return <WorkspaceCatalogContent serverId={serverId} />;
}

function WorkspaceCatalogContent({ serverId }: { serverId: string }) {
  const parentVisible = usePanelVisible();
  const retainedActive = useRetainedPanelActive();
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(true);
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [opened, setOpened] = useState<{
    serverId: string;
    workspaceId: string;
    tool: WorkspaceTool;
    intent?: WorkspaceToolIntent;
  } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const nextIntent = useRef(0);
  const { connected, choices, info, canRead, selected, computerName } = useWorkspaceCatalogScope(
    serverId,
    selections[serverId],
  );
  const actionActive = parentVisible && retainedActive && connected;
  const active = actionActive && expanded;
  useEffect(() => {
    if (active && canRead) return getHostRuntimeStore().acquireDirectoryDemand(serverId);
  }, [active, canRead, serverId]);
  const hasWorkspace = Boolean(selected);
  const rows = WORKSPACE_TOOL_CATALOG.filter((row) =>
    matchesCatalogSearch(query, [row.label, row.metadata, row.description]),
  );
  const selectWorkspace = useCallback(
    (id: string) => {
      if (!active || !choices.some((choice) => choice.id === id)) return;
      setSelections((previous) => ({ ...previous, [serverId]: id }));
      setModalOpen(false);
    },
    [active, choices, serverId],
  );
  const openTool = useCallback(
    (tool: WorkspaceTool, add = false) => {
      if (!actionActive || !selected || workspaceToolNotice(tool, info, connected, true)) return;
      const intent = add && tool !== "cleanup" ? { tool, id: ++nextIntent.current } : undefined;
      setOpened({ serverId, workspaceId: selected.id, tool, intent });
      setExpanded(true);
      setModalOpen(true);
    },
    [actionActive, selected, info, connected, serverId],
  );
  const close = useCallback(() => setModalOpen(false), []);
  const clearQuery = useCallback(() => setQuery(""), []);
  const openedIsCurrent = opened?.serverId === serverId && opened.workspaceId === selected?.id;
  const modalVisible = active && modalOpen && openedIsCurrent;
  const modalTitle =
    WORKSPACE_TOOL_CATALOG.find((row) => row.id === opened?.tool)?.label ?? "Workspace tools";
  const header = useMemo(
    () => ({ title: modalTitle, subtitle: selected?.label }),
    [modalTitle, selected?.label],
  );
  const toolbar = useMemo(
    () => (
      <WorkspaceScopeToolbar
        choices={choices}
        selected={selected}
        active={active}
        canRead={canRead}
        connected={connected}
        previousSelection={Boolean(selections[serverId])}
        onSelect={selectWorkspace}
      />
    ),
    [choices, selected, active, canRead, connected, selections, serverId, selectWorkspace],
  );
  const action = useMemo(
    () => (
      <WorkspaceAddMenu
        active={actionActive}
        info={info}
        connected={connected}
        hasWorkspace={hasWorkspace}
        onOpen={openTool}
      />
    ),
    [actionActive, info, connected, hasWorkspace, openTool],
  );
  return (
    <>
      <ToolsCatalogDrawer
        title="Workspace Tools"
        subtitle={computerName}
        toolbar={toolbar}
        searchLabel="Search workspace tools"
        query={query}
        onQueryChange={setQuery}
        expanded={expanded}
        onExpandedChange={setExpanded}
        action={action}
        testID="workspace-tools-catalog"
      >
        {rows.map((row) => (
          <WorkspaceCatalogRow
            key={row.id}
            row={row}
            active={active}
            notice={workspaceToolNotice(row.id, info, connected, hasWorkspace)}
            onOpen={openTool}
          />
        ))}
        {rows.length === 0 ? (
          <View style={styles.toolbar}>
            <Text style={styles.muted}>No workspace tools match your search.</Text>
            <Button size="sm" variant="ghost" onPress={clearQuery}>
              Clear search
            </Button>
          </View>
        ) : null}
      </ToolsCatalogDrawer>
      <AdaptiveModalSheet
        header={header}
        visible={Boolean(modalVisible)}
        onClose={close}
        keepMounted
        desktopMaxWidth={1000}
        desktopHeight="85%"
        scrollable={false}
        testID="workspace-tools-modal"
      >
        {opened ? (
          <WorkspaceToolsPanel
            serverId={opened.serverId}
            workspaceId={opened.workspaceId}
            tool={opened.tool}
            intent={opened.intent}
            active={Boolean(modalVisible)}
          />
        ) : null}
      </AdaptiveModalSheet>
    </>
  );
}

function workspaceScopeNotice(
  connected: boolean,
  canRead: boolean,
  selected: WorkspaceChoice | undefined,
  previousSelection: boolean,
) {
  if (!connected) return "This computer is offline. Reconnect to use workspace tools.";
  if (!canRead) return "Workspace access is required.";
  if (selected) return null;
  if (previousSelection) return "The selected workspace is unavailable. Choose another workspace.";
  return "Select a workspace. Your active work stays open.";
}

interface WorkspaceScopeToolbarProps {
  choices: WorkspaceChoice[];
  selected: WorkspaceChoice | undefined;
  active: boolean;
  canRead: boolean;
  connected: boolean;
  previousSelection: boolean;
  onSelect(id: string): void;
}
function WorkspaceScopeToolbar({
  choices,
  selected,
  active,
  canRead,
  connected,
  previousSelection,
  onSelect,
}: WorkspaceScopeToolbarProps) {
  const selectedDisplay = useMemo(() => (selected ? { label: selected.label } : null), [selected]);
  const notice = workspaceScopeNotice(connected, canRead, selected, previousSelection);
  return (
    <View style={styles.toolbar}>
      <SelectField
        label="Workspace"
        value={selected?.id ?? ""}
        selectedDisplay={selectedDisplay}
        options={choices}
        onChange={onSelect}
        disabled={!active || !canRead}
        placeholder="Select a workspace"
        emptyText="No available workspaces"
        size="sm"
      />
      {notice ? <Text style={styles.muted}>{notice}</Text> : null}
    </View>
  );
}

interface WorkspaceAddMenuProps {
  active: boolean;
  info: WorkspaceToolInfo;
  connected: boolean;
  hasWorkspace: boolean;
  onOpen: OpenWorkspaceTool;
}
function WorkspaceAddMenu({
  active,
  info,
  connected,
  hasWorkspace,
  onOpen,
}: WorkspaceAddMenuProps) {
  const compact = useIsCompactFormFactor();
  const canAdd =
    active &&
    ADD_CHOICES.some((choice) => !workspaceToolNotice(choice.tool, info, connected, hasWorkspace));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={!canAdd}
        accessibilityRole="button"
        accessibilityLabel="Add workspace tool"
        testID="workspace-tools-add"
        style={[styles.add, compact ? styles.addMd : styles.addSm, !canAdd && styles.disabled]}
      >
        <Text style={styles.addLabel}>Add</Text>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {ADD_CHOICES.map((choice) => (
          <WorkspaceAddMenuItem
            key={choice.tool}
            tool={choice.tool}
            label={choice.label}
            disabled={
              !active || Boolean(workspaceToolNotice(choice.tool, info, connected, hasWorkspace))
            }
            onOpen={onOpen}
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
function WorkspaceAddMenuItem({
  tool,
  label,
  disabled,
  onOpen,
}: {
  tool: WorkspaceTool;
  label: string;
  disabled: boolean;
  onOpen: OpenWorkspaceTool;
}) {
  const select = useCallback(() => onOpen(tool, true), [onOpen, tool]);
  return (
    <DropdownMenuItem disabled={disabled} onSelect={select}>
      {label}
    </DropdownMenuItem>
  );
}
function WorkspaceCatalogRow({
  row,
  active,
  notice,
  onOpen,
}: {
  row: CatalogRow;
  active: boolean;
  notice: string | null;
  onOpen: OpenWorkspaceTool;
}) {
  const open = useCallback(() => onOpen(row.id), [onOpen, row.id]);
  return (
    <View style={styles.row} testID={`workspace-tools-row-${row.id}`}>
      <View style={styles.description}>
        <Text style={styles.label}>{row.label}</Text>
        <Text style={styles.muted}>{row.metadata}</Text>
        <Text style={styles.muted}>{notice ?? row.description}</Text>
      </View>
      <Button
        size="sm"
        variant="outline"
        disabled={!active || Boolean(notice)}
        onPress={open}
        accessibilityLabel={`Open ${row.label}`}
      >
        Open
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  add: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    justifyContent: "center",
    alignItems: "center",
  },
  addSm: createControlGeometry(theme).buttonSm,
  addMd: createControlGeometry(theme).buttonMd,
  addLabel: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  disabled: { opacity: 0.5 },
  toolbar: { gap: theme.spacing[2] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  description: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
