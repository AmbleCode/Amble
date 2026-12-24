import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import Pencil from "lucide-react-native/icons/pencil";
import X from "lucide-react-native/icons/x";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { AdaptiveModalSheet, AdaptiveTextInput } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import type { SidebarWorkspacePlacement } from "@/hooks/use-sidebar-workspaces-list";
import type { Theme } from "@/styles/theme";
import { LauncherAppTile, type Launcher } from "./app-tile";
import { LauncherDragCell, LauncherDragSurface } from "./drag";
import {
  UNGROUP_CELL_ID,
  beforeCellId,
  groupCellId,
  parseLauncherCellId,
  projectCellId,
} from "./drag.types";
import { moveLauncherProjectAfter, moveLauncherProjectBefore } from "./arrangement";
import {
  resolveProjectGroupName,
  useProjectGroups,
  type ProjectGroup,
} from "@/stores/project-groups-store";
import { useSidebarOrderStore } from "@/stores/sidebar-order-store";

const ThemedX = withUnistyles(X);
const ThemedPencil = withUnistyles(Pencil);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export type FolderDestination =
  | { kind: "project"; projectViewKey: string; beforeKey: string; label: string }
  | { kind: "group"; groupId: string; beforeKey: string; label: string };

type ProjectPlacement = SidebarWorkspacePlacement & { projectViewKey: string };

function isProjectPlacement(placement: SidebarWorkspacePlacement): placement is ProjectPlacement {
  return placement.projectViewKey !== null;
}

/** A home-screen folder whose members can be reordered or dragged back to projects. */
export function LauncherFolderSheet({
  group,
  members,
  destinations,
  visibleProjectKeys,
  visible,
  iconDataUriByKey,
  launcher,
  launching,
  setLaunching,
  onClose,
  onDismiss,
  onError,
}: {
  group: ProjectGroup | null;
  members: readonly SidebarWorkspacePlacement[];
  destinations: readonly FolderDestination[];
  visibleProjectKeys: readonly string[];
  visible: boolean;
  iconDataUriByKey: ReadonlyMap<string, string | null>;
  launcher: Launcher;
  launching: boolean;
  setLaunching(value: boolean): void;
  onClose(): void;
  onDismiss(): void;
  onError(message: string): void;
}) {
  const renameGroup = useProjectGroups((state) => state.renameGroup);
  const removeFromGroup = useProjectGroups((state) => state.removeFromGroup);
  const addToGroup = useProjectGroups((state) => state.addToGroup);
  const applyProjectDrop = useProjectGroups((state) => state.applyProjectDrop);
  const reorderMembers = useProjectGroups((state) => state.reorderMembers);
  const getProjectOrder = useSidebarOrderStore((state) => state.getProjectOrder);
  const setProjectOrder = useSidebarOrderStore((state) => state.setProjectOrder);
  const [shownGroup, setShownGroup] = useState<ProjectGroup | null>(group);
  const [editingName, setEditingName] = useState(false);
  const draftNameRef = useRef("");

  useEffect(() => {
    if (group) setShownGroup(group);
  }, [group]);
  useEffect(() => {
    if (!visible) setEditingName(false);
  }, [visible]);

  const beginRename = useCallback(() => {
    draftNameRef.current = shownGroup?.name ?? "";
    setEditingName(true);
  }, [shownGroup]);
  const commitRename = useCallback(() => {
    if (!shownGroup) return;
    renameGroup(shownGroup.id, draftNameRef.current);
    setEditingName(false);
  }, [renameGroup, shownGroup]);
  const updateDraftName = useCallback((text: string) => {
    draftNameRef.current = text;
  }, []);
  const moveToTopLevel = useCallback(
    (sourceKey: string, beforeKey: string | null) => {
      if (!shownGroup) return;
      removeFromGroup(shownGroup.id, sourceKey);
      setProjectOrder(
        moveLauncherProjectBefore({
          savedOrder: getProjectOrder(),
          visibleKeys: visibleProjectKeys,
          sourceKey,
          beforeKey,
        }),
      );
    },
    [getProjectOrder, removeFromGroup, setProjectOrder, shownGroup, visibleProjectKeys],
  );
  const keepAtTarget = useCallback(
    (sourceKey: string, afterKey: string) => {
      setProjectOrder(
        moveLauncherProjectAfter({
          savedOrder: getProjectOrder(),
          visibleKeys: visibleProjectKeys,
          sourceKey,
          afterKey,
        }),
      );
    },
    [getProjectOrder, setProjectOrder, visibleProjectKeys],
  );
  const handleDrop = useCallback(
    (sourceId: string, targetId: string) => {
      if (!shownGroup) return;
      const source = parseLauncherCellId(sourceId);
      if (source?.kind !== "project" || !shownGroup.keys.includes(source.projectViewKey)) return;
      if (targetId === UNGROUP_CELL_ID) return moveToTopLevel(source.projectViewKey, null);
      const target = parseLauncherCellId(targetId);
      if (target?.kind === "before") {
        return moveToTopLevel(source.projectViewKey, target.projectViewKey);
      }
      if (target?.kind === "group") {
        if (target.groupId !== shownGroup.id) {
          addToGroup(target.groupId, source.projectViewKey);
          const destination = destinations.find(
            (entry) => entry.kind === "group" && entry.groupId === target.groupId,
          );
          if (destination) keepAtTarget(source.projectViewKey, destination.beforeKey);
        }
        return;
      }
      if (target?.kind !== "project") return;
      if (shownGroup.keys.includes(target.projectViewKey)) {
        reorderMembers(shownGroup.id, source.projectViewKey, target.projectViewKey);
      } else {
        applyProjectDrop(source.projectViewKey, target.projectViewKey);
        keepAtTarget(source.projectViewKey, target.projectViewKey);
      }
    },
    [
      addToGroup,
      applyProjectDrop,
      destinations,
      keepAtTarget,
      moveToTopLevel,
      reorderMembers,
      shownGroup,
    ],
  );

  const header = useMemo(
    () => ({
      title: shownGroup ? resolveProjectGroupName(shownGroup) : "",
      back: { onPress: onClose, accessibilityLabel: "Back to projects" },
      actions: (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Rename group"
          onPress={beginRename}
          hitSlop={8}
          testID="launcher-group-rename"
        >
          <ThemedPencil size={16} uniProps={mutedIcon} />
        </Pressable>
      ),
    }),
    [beginRename, onClose, shownGroup],
  );

  // A folder holds projects, so a placement that belongs to no project never appears in one.
  const projectMembers = useMemo(() => members.filter(isProjectPlacement), [members]);
  const rows = useMemo(() => {
    const chunked: ProjectPlacement[][] = [];
    for (let index = 0; index < projectMembers.length; index += 2) {
      chunked.push(projectMembers.slice(index, index + 2));
    }
    return chunked;
  }, [projectMembers]);

  if (!shownGroup) return null;
  return (
    <AdaptiveModalSheet
      webOverlay
      visible={visible}
      onClose={onClose}
      onDismiss={onDismiss}
      header={header}
      testID="launcher-folder-sheet"
    >
      <View style={styles.body}>
        {editingName ? (
          <View style={styles.renameRow}>
            <AdaptiveTextInput
              style={styles.renameInput}
              initialValue={shownGroup.name}
              resetKey={shownGroup.id}
              accessibilityLabel="Group name"
              placeholder="Group name"
              autoFocus
              maxLength={60}
              onChangeText={updateDraftName}
              onSubmitEditing={commitRename}
              onBlur={commitRename}
              testID="launcher-group-name-input"
            />
            <Button variant="ghost" size="sm" onPress={commitRename}>
              Save
            </Button>
          </View>
        ) : null}
        <LauncherDragSurface onDrop={handleDrop}>
          <View style={styles.grid}>
            {rows.map((row) => (
              <FolderMemberRow
                key={row[0]?.projectViewKey}
                row={row}
                groupId={shownGroup.id}
                iconDataUriByKey={iconDataUriByKey}
                launcher={launcher}
                launching={launching}
                setLaunching={setLaunching}
                onClose={onClose}
                onError={onError}
              />
            ))}
          </View>
          <View style={styles.destinations}>
            <Text style={styles.ungroupTitle}>Place a project</Text>
            {destinations.map((destination) => (
              <FolderDestinationTargets
                key={`${destination.kind}:${destination.beforeKey}`}
                destination={destination}
              />
            ))}
            <LauncherDragCell id={UNGROUP_CELL_ID} draggable={false}>
              <View style={styles.ungroupTarget} testID="launcher-ungroup-target">
                <Text style={styles.ungroupTitle}>Move to end of projects</Text>
              </View>
            </LauncherDragCell>
          </View>
        </LauncherDragSurface>
        <Text style={styles.note}>
          {projectMembers.length > 1
            ? "Drag onto a member to reorder, or onto a place below to move or group it."
            : "Drag to a place below, or use the remove button to ungroup."}
        </Text>
      </View>
    </AdaptiveModalSheet>
  );
}

function FolderDestinationTargets({ destination }: { destination: FolderDestination }) {
  const groupTarget = destination.kind === "group";
  const targetId = groupTarget
    ? groupCellId(destination.groupId)
    : projectCellId(destination.projectViewKey);
  return (
    <View style={styles.destinationRow}>
      <LauncherDragCell id={beforeCellId(destination.beforeKey)} draggable={false}>
        <View
          style={styles.ungroupTarget}
          testID={`launcher-insert-before-${destination.beforeKey}`}
        >
          <Text style={styles.note}>Before {destination.label}</Text>
        </View>
      </LauncherDragCell>
      <LauncherDragCell id={targetId} draggable={false}>
        <View style={styles.ungroupTarget} testID={`launcher-group-target-${targetId}`}>
          <Text style={styles.note}>
            {groupTarget ? "Into " : "Group with "}
            {destination.label}
          </Text>
        </View>
      </LauncherDragCell>
    </View>
  );
}

interface FolderMemberRowProps {
  row: readonly ProjectPlacement[];
  groupId: string;
  iconDataUriByKey: ReadonlyMap<string, string | null>;
  launcher: Launcher;
  launching: boolean;
  setLaunching(value: boolean): void;
  onClose(): void;
  onError(message: string): void;
}

function FolderMemberRow({ row, ...shared }: FolderMemberRowProps) {
  return (
    <View style={styles.gridRow}>
      {row.map((member) => (
        <FolderMember key={member.projectViewKey} member={member} {...shared} />
      ))}
      {row.length === 1 ? <View style={styles.memberPlaceholder} /> : null}
    </View>
  );
}

function FolderMember({
  member,
  groupId,
  iconDataUriByKey,
  launcher,
  launching,
  setLaunching,
  onClose,
  onError,
}: Omit<FolderMemberRowProps, "row"> & { member: ProjectPlacement }) {
  const removeFromGroup = useProjectGroups((state) => state.removeFromGroup);
  const remove = useCallback(
    () => removeFromGroup(groupId, member.projectViewKey),
    [groupId, member.projectViewKey, removeFromGroup],
  );
  return (
    <LauncherDragCell id={projectCellId(member.projectViewKey)}>
      <View style={styles.memberCell}>
        <LauncherAppTile
          placement={member}
          launcher={launcher}
          onClose={onClose}
          onError={onError}
          iconDataUri={iconDataUriByKey.get(member.projectViewKey) ?? null}
          launching={launching}
          setLaunching={setLaunching}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${member.projectName} from group`}
          onPress={remove}
          hitSlop={6}
          style={styles.removeButton}
          testID={`launcher-group-remove-${member.projectViewKey}`}
        >
          <ThemedX size={12} uniProps={mutedIcon} />
        </Pressable>
      </View>
    </LauncherDragCell>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[3] },
  renameRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  renameInput: { flex: 1, minWidth: 0 },
  grid: { gap: theme.spacing[3], width: "100%" },
  gridRow: { flexDirection: "row", gap: theme.spacing[3], width: "100%" },
  memberCell: { flex: 1, minWidth: 0, position: "relative" },
  memberPlaceholder: { flex: 1, minWidth: 0 },
  destinations: { gap: theme.spacing[2] },
  destinationRow: { flexDirection: "row", gap: theme.spacing[2] },
  ungroupTarget: {
    minHeight: 44,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
    alignItems: "center",
    justifyContent: "center",
  },
  ungroupTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
  },
  removeButton: {
    position: "absolute",
    top: 0,
    right: theme.spacing[2],
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    zIndex: 2,
  },
  note: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
}));
