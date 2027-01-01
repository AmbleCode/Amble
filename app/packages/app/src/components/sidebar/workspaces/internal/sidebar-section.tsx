// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  memo,
  useCallback,
  useMemo,
  useSyncExternalStore,
  type ComponentProps,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { router, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { GestureType } from "react-native-gesture-handler";
import { StyleSheet } from "react-native-unistyles";
import Plus from "lucide-react-native/icons/plus";
import type { DraggableRenderItemInfo } from "@/components/draggable-list";
import type { DraggableListDragHandleProps } from "@/components/draggable-list.types";
import {
  SidebarFilterEmptyState,
  SidebarProjectEmptyState,
} from "@/components/sidebar/empty-states";
import {
  ProjectGroupDragCell,
  ProjectGroupDragSurface,
} from "@/components/sidebar/project-group-drag";
import {
  groupDragId,
  projectDragId,
  type ProjectDropPlacement,
} from "@/components/sidebar/project-group-drop";
import { ProjectGroupHeaderRow } from "@/components/sidebar/project-group-header-row";
import { SidebarAgentListSkeleton } from "@/components/sidebar-agent-list-skeleton";
import { resolveSidebarGroupVisibility } from "@/components/sidebar/sidebar-group-visibility";
import { sidebarGroupStyles } from "@/components/sidebar/sidebar-group-header";
import { SidebarGroupLink, SidebarShowMoreLink } from "@/components/sidebar/sidebar-group-link";
import { useSidebarGroupReveal } from "@/components/sidebar/sidebar-list-scroll";
import {
  SidebarScrollAnchor,
  SidebarScrollOwner,
} from "@/components/sidebar/sidebar-scroll-anchor";
import { SidebarSectionBody } from "@/components/sidebar/sidebar-section-header";
import type { ToggleSidebarWorkspacePin } from "@/hooks/use-sidebar-workspace-pin";
import { resolveProjectGroupName } from "@/stores/project-groups-store";
import { buildNewWorkspaceRoute } from "@/utils/host-routes";
import { resolveProjectCreateHost } from "@/utils/sidebar-project-row-model";
import { useSidebarModelStores } from "./model-provider";
import { SidebarDragSequence } from "./sidebar-drag-sequence";
import { SidebarHeader } from "./sidebar-header";
import { SidebarWorkspaceRow } from "./sidebar-workspace-row";
import { WorkspaceGroupsBlock } from "./workspace-groups-block";
import type {
  Block,
  CreateTarget,
  Fold,
  ResolvedSectionRows,
  RowOrder,
  SectionRowVisibility,
  SidebarRowPlacement,
  SidebarSection,
} from "./types";

const NOOP = () => {};
const EMPTY_WATCHED_KEYS: readonly string[] = [];
const rowKeyExtractor = (row: SidebarRowPlacement) => row.key;

/**
 * Resolves a section's visible rows against active selection. Sections with no hidden rows
 * (`null` or `kind === "all"`) never subscribe to `selectionStore`; `collapsed` and `truncated`
 * sections subscribe strictly to their hidden/overflow keys.
 */
function useResolvedSectionRows(rows: SectionRowVisibility | null): ResolvedSectionRows {
  const stores = useSidebarModelStores();
  const watchedKeys = useMemo(() => {
    if (rows === null || rows.kind === "all") return EMPTY_WATCHED_KEYS;
    const source = rows.kind === "collapsed" ? rows.hiddenItems : rows.overflowItems;
    return source.map((row) => row.key);
  }, [rows]);

  const subscribe = useCallback(
    (listener: () => void) =>
      watchedKeys.length > 0 ? stores.selectionStore.subscribeKeys(watchedKeys, listener) : NOOP,
    [stores, watchedKeys],
  );

  const getSnapshot = useCallback(() => {
    if (watchedKeys.length === 0) return null;
    const activeKey = stores.selectionStore.getEffectiveKey();
    if (activeKey !== null && watchedKeys.includes(activeKey)) {
      return activeKey;
    }
    return null;
  }, [stores, watchedKeys]);

  const matchedKey = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return useMemo(() => resolveSidebarGroupVisibility(rows, matchedKey), [matchedKey, rows]);
}

/** Whether the open workspace is among these, which folding has put out of sight. */
function useHoldsSelection(workspaceKeys: readonly string[]): boolean {
  const stores = useSidebarModelStores();
  const subscribe = useCallback(
    (listener: () => void) =>
      workspaceKeys.length > 0
        ? stores.selectionStore.subscribeKeys(workspaceKeys, listener)
        : NOOP,
    [stores, workspaceKeys],
  );
  const getSnapshot = useCallback(() => {
    const activeKey = stores.selectionStore.getEffectiveKey();
    return activeKey !== null && workspaceKeys.includes(activeKey);
  }, [stores, workspaceKeys]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function AnchoredWorkspaceRow(props: ComponentProps<typeof SidebarWorkspaceRow>) {
  return (
    <SidebarScrollAnchor id={`row:${props.row.key}`}>
      <SidebarWorkspaceRow {...props} />
    </SidebarScrollAnchor>
  );
}

export interface SidebarSectionCallbacks {
  onToggleFold: (fold: Fold) => void;
  onToggleMore: (expandKey: string) => void;
  onReorderRows: (order: RowOrder, reorderedVisibleKeys: string[]) => void;
  onProjectDrop: (input: {
    sections: readonly SidebarSection[];
    sourceId: string;
    targetId: string;
    placement: ProjectDropPlacement;
  }) => void;
  onToggleProjectGroup: (groupId: string) => void;
  onToggleWorkspacePin: ToggleSidebarWorkspacePin;
  onBeforeCreateNavigate?: () => void;
  onAddProject?: () => void;
  onImportSession?: () => void;
  parentGestureRef?: MutableRefObject<GestureType | undefined>;
  dragGestureHostActive?: boolean;
}

export interface SidebarSectionViewProps {
  section: SidebarSection;
  callbacks: SidebarSectionCallbacks;
  drag?: () => void;
  isDragging?: boolean;
  dragHandleProps?: DraggableListDragHandleProps;
  /** Drawn in place of a top-level section's own header. */
  headerOverride?: ReactNode;
}

/**
 * One generic recursive section renderer for every sidebar section and group.
 * Resolves `section.rows` visibility (`all | collapsed | truncated`) and renders `section.body`
 * blocks (`sections | empty | create`) purely from section data and declared layout capabilities.
 */
export const SidebarSectionView = memo(function SidebarSectionView({
  section,
  callbacks,
  drag,
  isDragging = false,
  dragHandleProps,
  headerOverride,
}: SidebarSectionViewProps) {
  if (section.layout === "section") {
    return (
      <TopLevelSectionView
        section={section}
        callbacks={callbacks}
        headerOverride={headerOverride}
      />
    );
  }

  if (section.layout === "projectGroup") {
    return <ProjectGroupSectionView section={section} callbacks={callbacks} />;
  }

  return (
    <GroupSectionView
      section={section}
      callbacks={callbacks}
      drag={drag}
      isDragging={isDragging}
      dragHandleProps={dragHandleProps}
    />
  );
});

function SectionMoreLink({
  expandKey,
  more,
  onToggleMore,
}: {
  expandKey: string | null;
  more: ResolvedSectionRows["more"];
  onToggleMore: (expandKey: string) => void;
}) {
  const handlePress = useCallback(() => {
    if (expandKey !== null) {
      onToggleMore(expandKey);
    }
  }, [expandKey, onToggleMore]);

  if (!more) return null;
  return (
    <SidebarShowMoreLink
      expanded={more.expanded}
      hiddenCount={more.hiddenCount}
      onPress={handlePress}
      testID={more.testID}
    />
  );
}

function TopLevelSectionView({
  section,
  callbacks,
  headerOverride,
}: {
  section: SidebarSection;
  callbacks: SidebarSectionCallbacks;
  headerOverride?: ReactNode;
}) {
  const resolved = useResolvedSectionRows(section.rows);
  const hasRowList = resolved.listTestID !== null;
  const hasContent =
    resolved.leading !== null || hasRowList || section.body.length > 0 || resolved.more !== null;

  let rowListNode = null;
  if (resolved.listTestID !== null) {
    rowListNode =
      resolved.order !== null ? (
        <DraggableRowsBlock
          items={resolved.items}
          order={resolved.order}
          testID={resolved.listTestID}
          callbacks={callbacks}
        />
      ) : (
        <View testID={resolved.listTestID}>
          {resolved.items.map((row) => (
            <AnchoredWorkspaceRow
              key={row.key}
              row={row}
              onToggleWorkspacePin={callbacks.onToggleWorkspacePin}
            />
          ))}
        </View>
      );
  }

  const bodyNodes = (
    <>
      {resolved.leading ? (
        <AnchoredWorkspaceRow
          key={resolved.leading.key}
          row={resolved.leading}
          onToggleWorkspacePin={callbacks.onToggleWorkspacePin}
        />
      ) : null}
      {rowListNode}
      {section.body.map((block, index) => (
        <SectionBlockView key={blockKey(block, index)} block={block} callbacks={callbacks} />
      ))}
      <SectionMoreLink
        expandKey={section.expandKey}
        more={resolved.more}
        onToggleMore={callbacks.onToggleMore}
      />
    </>
  );

  let effectiveBodySpacing = section.bodySpacing;
  if (section.rows !== null) {
    effectiveBodySpacing = hasContent
      ? { first: "row", last: resolved.more ? "link" : "row" }
      : undefined;
  }

  let wrappedBody = null;
  if (hasContent) {
    wrappedBody = effectiveBodySpacing ? (
      <SidebarSectionBody first={effectiveBodySpacing.first} last={effectiveBodySpacing.last}>
        {bodyNodes}
      </SidebarSectionBody>
    ) : (
      bodyNodes
    );
  }

  const header = section.header ? (
    <SidebarHeader
      header={section.header}
      peek={resolved.leading !== null}
      onToggleFold={callbacks.onToggleFold}
      onBeforeCreateNavigate={callbacks.onBeforeCreateNavigate}
    />
  ) : null;

  const headerId = `section:${section.key}`;
  const headerNode = headerOverride ?? header;
  const inner = (
    <>
      {headerNode ? <SidebarScrollAnchor id={headerId}>{headerNode}</SidebarScrollAnchor> : null}
      {section.rows ? (
        <SidebarScrollOwner id={headerId}>{wrappedBody}</SidebarScrollOwner>
      ) : (
        // A heading over whole sections is no stand-in for one of them: it would mean the top.
        wrappedBody
      )}
    </>
  );

  if (section.testID) {
    return <View testID={section.testID}>{inner}</View>;
  }
  return inner;
}

function GroupSectionView({
  section,
  callbacks,
  drag,
  isDragging,
  dragHandleProps,
}: {
  section: SidebarSection;
  callbacks: SidebarSectionCallbacks;
  drag?: () => void;
  isDragging: boolean;
  dragHandleProps?: DraggableListDragHandleProps;
}) {
  const groupReveal = useSidebarGroupReveal();
  const resolved = useResolvedSectionRows(section.rows);

  let content = null;
  if (resolved.listTestID === null) {
    content = (
      <>
        {resolved.leading ? (
          <View testID={resolved.leadingListTestID}>
            <AnchoredWorkspaceRow
              key={resolved.leading.key}
              row={resolved.leading}
              onToggleWorkspacePin={callbacks.onToggleWorkspacePin}
            />
          </View>
        ) : null}
        {section.body.map((block, index) => (
          <SectionBlockView key={blockKey(block, index)} block={block} callbacks={callbacks} />
        ))}
        <SectionMoreLink
          expandKey={section.expandKey}
          more={resolved.more}
          onToggleMore={callbacks.onToggleMore}
        />
      </>
    );
  } else if (resolved.order === null) {
    content = (
      <View testID={resolved.listTestID}>
        {resolved.leading ? (
          <AnchoredWorkspaceRow
            key={resolved.leading.key}
            row={resolved.leading}
            onToggleWorkspacePin={callbacks.onToggleWorkspacePin}
          />
        ) : null}
        {resolved.items.map((row) => (
          <AnchoredWorkspaceRow
            key={row.key}
            row={row}
            onToggleWorkspacePin={callbacks.onToggleWorkspacePin}
          />
        ))}
        <SectionMoreLink
          expandKey={section.expandKey}
          more={resolved.more}
          onToggleMore={callbacks.onToggleMore}
        />
      </View>
    );
  } else {
    content = (
      <>
        {resolved.leading ? (
          <AnchoredWorkspaceRow
            key={resolved.leading.key}
            row={resolved.leading}
            onToggleWorkspacePin={callbacks.onToggleWorkspacePin}
          />
        ) : null}
        <DraggableRowsBlock
          items={resolved.items}
          order={resolved.order}
          testID={resolved.listTestID}
          callbacks={callbacks}
        />
        <SectionMoreLink
          expandKey={section.expandKey}
          more={resolved.more}
          onToggleMore={callbacks.onToggleMore}
        />
      </>
    );
  }

  return (
    <View
      ref={groupReveal.ref}
      onLayout={groupReveal.onLayout}
      collapsable={false}
      role={section.accessibilityLabel ? "group" : undefined}
      accessibilityLabel={section.accessibilityLabel}
      style={sidebarGroupStyles.block}
      testID={section.testID}
    >
      {section.header ? (
        <SidebarScrollAnchor id={`section:${section.key}`}>
          <SidebarHeader
            header={section.header}
            onToggleFold={callbacks.onToggleFold}
            onExpand={groupReveal.expanding}
            onBeforeCreateNavigate={callbacks.onBeforeCreateNavigate}
            drag={drag}
            isDragging={isDragging}
            dragHandleProps={dragHandleProps}
          />
        </SidebarScrollAnchor>
      ) : null}
      <SidebarScrollOwner id={`section:${section.key}`}>{content}</SidebarScrollOwner>
    </View>
  );
}

function blockKey(block: Block, index: number): string {
  switch (block.kind) {
    case "sections":
      return `sections:${block.testID ?? index}`;
    case "empty":
      return `empty:${block.view}`;
    case "create":
      return `create:${block.target.ghostTestID}`;
    case "workspaceGroups":
      return `workspaceGroups:${block.projectKey}`;
  }
}

function SectionBlockView({
  block,
  callbacks,
}: {
  block: Block;
  callbacks: SidebarSectionCallbacks;
}) {
  switch (block.kind) {
    case "workspaceGroups":
      return <WorkspaceGroupsBlock block={block} callbacks={callbacks} />;

    case "sections":
      if (block.order !== null) {
        return <ProjectListBlock items={block.items} testID={block.testID} callbacks={callbacks} />;
      }
      return (
        <>
          {block.items.map((child) => (
            <SidebarSectionView key={child.key} section={child} callbacks={callbacks} />
          ))}
        </>
      );

    case "empty":
      if (block.view === "clearFilters") {
        return <SidebarFilterEmptyState />;
      }
      if (block.view === "loading") {
        return <SidebarAgentListSkeleton inset={false} />;
      }
      return (
        <SidebarProjectEmptyState
          onAddProject={callbacks.onAddProject}
          onImportSession={callbacks.onImportSession}
        />
      );

    case "create":
      return (
        <NewWorkspaceGhostRow
          target={block.target}
          onBeforeCreateNavigate={callbacks.onBeforeCreateNavigate}
        />
      );
  }
}

function DraggableRowsBlock({
  items,
  order,
  testID,
  callbacks,
}: {
  items: readonly SidebarRowPlacement[];
  order: RowOrder;
  testID: string;
  callbacks: SidebarSectionCallbacks;
}) {
  const { onToggleWorkspacePin, onReorderRows, parentGestureRef, dragGestureHostActive } =
    callbacks;

  const renderRow = useCallback(
    ({ item, drag, isActive, dragHandleProps }: DraggableRenderItemInfo<SidebarRowPlacement>) => (
      <AnchoredWorkspaceRow
        row={item}
        onToggleWorkspacePin={onToggleWorkspacePin}
        drag={drag}
        isDragging={isActive}
        dragHandleProps={dragHandleProps}
      />
    ),
    [onToggleWorkspacePin],
  );

  const handleReorderKeys = useCallback(
    (keys: string[]) => {
      onReorderRows(order, keys);
    },
    [onReorderRows, order],
  );

  return (
    <SidebarDragSequence
      items={items}
      keyExtractor={rowKeyExtractor}
      renderItem={renderRow}
      onReorderKeys={handleReorderKeys}
      testID={testID}
      extraData={onToggleWorkspacePin}
      parentGestureRef={parentGestureRef}
      dragGestureHostActive={dragGestureHostActive}
    />
  );
}

const NOOP_DRAG = () => {};

/**
 * Amble: dragging a project over another offers to group with it or to move beside it; dragging
 * over a folder offers to move into it. The drop hint names the outcome before the drop.
 */
function ProjectListBlock({
  items,
  testID,
  callbacks,
}: {
  items: readonly SidebarSection[];
  testID?: string;
  callbacks: SidebarSectionCallbacks;
}) {
  const { onProjectDrop, parentGestureRef, dragGestureHostActive } = callbacks;
  const handleDrop = useCallback(
    (sourceId: string, targetId: string, placement: ProjectDropPlacement) => {
      onProjectDrop({ sections: items, sourceId, targetId, placement });
    },
    [items, onProjectDrop],
  );

  return (
    <ProjectGroupDragSurface
      onDrop={handleDrop}
      enabled={dragGestureHostActive !== false}
      simultaneousGestureRef={parentGestureRef}
    >
      <View style={styles.sectionsListContainer} testID={testID}>
        {items.map((section) =>
          section.projectGroup ? (
            <SidebarSectionView key={section.key} section={section} callbacks={callbacks} />
          ) : (
            <ProjectGroupDragCell
              key={section.key}
              id={projectDragId(section.orderKey ?? section.key)}
              label={section.accessibilityLabel ?? ""}
            >
              {(handle) => (
                <SidebarSectionView
                  section={section}
                  callbacks={callbacks}
                  drag={NOOP_DRAG}
                  dragHandleProps={handle}
                />
              )}
            </ProjectGroupDragCell>
          ),
        )}
      </View>
    </ProjectGroupDragSurface>
  );
}

function ProjectGroupSectionView({
  section,
  callbacks,
}: {
  section: SidebarSection;
  callbacks: SidebarSectionCallbacks;
}) {
  const { onToggleProjectGroup } = callbacks;
  const groupId = section.projectGroup?.group.id;
  const holdsSelection = useHoldsSelection(
    section.projectGroup?.hiddenWorkspaceKeys ?? EMPTY_WATCHED_KEYS,
  );
  const handleToggle = useCallback(() => {
    if (groupId) onToggleProjectGroup(groupId);
  }, [groupId, onToggleProjectGroup]);
  if (!section.projectGroup) return null;
  const { group, collapsed, status } = section.projectGroup;
  const name = resolveProjectGroupName(group);
  const members = section.body.flatMap((block) => (block.kind === "sections" ? block.items : []));

  return (
    <ProjectGroupDragCell id={groupDragId(group.id)} label={name}>
      {(handle) => (
        <View
          role="group"
          accessibilityLabel={name}
          style={collapsed ? undefined : sidebarGroupStyles.block}
        >
          <SidebarScrollAnchor id={`folder:${group.id}`}>
            <ProjectGroupHeaderRow
              group={group}
              collapsed={collapsed}
              status={status}
              holdsSelection={holdsSelection}
              onToggleCollapsed={handleToggle}
              drag={NOOP_DRAG}
              isDragging={false}
              dragHandleProps={handle}
            />
          </SidebarScrollAnchor>
          {collapsed ? null : (
            <View
              style={styles.projectGroupMembers}
              testID={`sidebar-project-group-members-${group.id}`}
            >
              <SidebarScrollOwner id={`folder:${group.id}`}>
                {members.map((member) => (
                  <ProjectGroupDragCell
                    key={member.key}
                    id={projectDragId(member.orderKey ?? member.key)}
                    label={member.accessibilityLabel ?? ""}
                    groupId={group.id}
                    groupLabel={name}
                  >
                    {(memberHandle) => (
                      <SidebarSectionView
                        section={member}
                        callbacks={callbacks}
                        drag={NOOP_DRAG}
                        dragHandleProps={memberHandle}
                      />
                    )}
                  </ProjectGroupDragCell>
                ))}
              </SidebarScrollOwner>
            </View>
          )}
        </View>
      )}
    </ProjectGroupDragCell>
  );
}

function NewWorkspaceGhostRow({
  target,
  onBeforeCreateNavigate,
}: {
  target: Extract<CreateTarget, { kind: "inProject" }>;
  onBeforeCreateNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const stores = useSidebarModelStores();
  const handlePress = useCallback(() => {
    onBeforeCreateNavigate?.();
    const host = resolveProjectCreateHost(target, stores.selectionStore.getRawServerId());
    router.navigate(
      buildNewWorkspaceRoute({
        serverId: host.serverId,
        sourceDirectory: host.iconWorkingDir,
        displayName: target.displayName,
        projectId: host.projectId,
      }) as Href,
    );
  }, [onBeforeCreateNavigate, stores, target]);

  return (
    <SidebarGroupLink
      label={t("sidebar.workspace.actions.newWorkspace")}
      icon={Plus}
      accessibilityLabel={t("sidebar.workspace.actions.createWorkspaceFor", {
        projectName: target.displayName,
      })}
      onPress={handlePress}
      testID={target.ghostTestID}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  sectionsListContainer: {
    width: "100%",
  },
  projectGroupMembers: {
    paddingLeft: theme.spacing[2],
  },
}));
