// Spaces in the new Bots layout: the person's Spaces, each Space's pages, one page open for
// reading and editing, and a page's chat. It is Amble's own library and page document (the ones
// the current layout mounts), over the same device Bots store and the same guarded page actions, so
// pages are created, saved, shared, synced between computers and exported exactly as before.
import * as Clipboard from "expo-clipboard";
import { useCallback, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { generateDraftId } from "@/stores/draft-keys";
import { confirmDialog } from "@/utils/confirm-dialog";
import { useHostRuntimeConnectionStatuses } from "@/runtime/host-runtime";
import { addSpace } from "../actions";
import { dotsRepository as repository } from "../device-store";
import type { DotsWorkspaceActions } from "../dot-home";
import { exportDotPage } from "../export";
import { useBotsStrings } from "../kit/strings";
import { botsColor } from "../kit/tokens";
import { buildBotsPageLink, type DotChat, type DotsData, type Page, type Space } from "../model";
import { BotsPageSyncStatus } from "../page-sync-status";
import { SpaceLibrary, SpaceSettings, PageDocument } from "../space-workspace";
import { framePageActions } from "./bot-removal";
import { useChordsStyles } from "../styles";

export interface SpacesPlaceProps {
  data: DotsData;
  hosts: readonly { serverId: string; label: string; available?: boolean }[];
  notify(message: string): void;
  /** Shows a chat in its Bot's place beside the column. */
  openChat(chat: DotChat): void;
  /** Opens the current layout at a Bot, for what is not in the new layout yet. */
  openInCurrent(botId?: string): void;
  close(): void;
}

const noComposer: NonNullable<DotsWorkspaceActions["renderComposer"]> = () => null;

function SpaceChip({
  space,
  active,
  select,
}: {
  space: Space;
  active: boolean;
  select(id: string): void;
}) {
  const { t } = useBotsStrings();
  const press = useCallback(() => select(space.id), [select, space.id]);
  return (
    <Button
      size="sm"
      variant={active ? "secondary" : "ghost"}
      onPress={press}
      testID={`bots-next-space-${space.id}`}
    >
      {space.name || t("Space")}
    </Button>
  );
}

function SpaceBody({
  space,
  page,
  editing,
  data,
  actions,
  settings,
  closeEditing,
}: {
  space: Space;
  page: Page | undefined;
  editing: Space | undefined;
  data: DotsData;
  actions: DotsWorkspaceActions;
  settings(): void;
  closeEditing(): void;
}) {
  if (editing)
    return (
      <SpaceSettings
        key={editing.id}
        space={editing}
        data={data}
        actions={actions}
        close={closeEditing}
      />
    );
  if (page)
    return <PageDocument key={page.id} page={page} data={data} actions={actions} compact={false} />;
  return (
    <SpaceLibrary key={space.id} space={space} data={data} actions={actions} settings={settings} />
  );
}

export function SpacesPlace({
  data,
  hosts,
  notify,
  openChat,
  openInCurrent,
  close,
}: SpacesPlaceProps) {
  const { t } = useBotsStrings();
  const styles = useChordsStyles();
  const [editing, setEditing] = useState<string | null>(null);
  const statuses = useHostRuntimeConnectionStatuses(hosts.map((host) => host.serverId));
  const space = data.spaces.find((entry) => entry.id === data.selectedSpaceId) ?? data.spaces[0];
  const page = data.pages.find(
    (entry) => entry.id === data.selectedPageId && entry.spaceId === space?.id,
  );
  // Starting a page's chat prepares a draft with the page staged, model and profile checks and the
  // chat link, which only the current layout does for now; a page chat that exists opens here.
  const prepareChat = useCallback<DotsWorkspaceActions["prepareChat"]>(
    (dot) => {
      notify("Starting a page chat opens in the current layout for now.");
      openInCurrent(dot.id);
    },
    [notify, openInCurrent],
  );
  const actions = useMemo<DotsWorkspaceActions>(
    () => ({
      ...framePageActions(notify),
      change: repository.change,
      createId: generateDraftId,
      confirm: confirmDialog,
      policyReady: true,
      save: () => void repository.flush(),
      hosts: hosts.map((host) => ({
        serverId: host.serverId,
        label: host.label,
        available: statuses.get(host.serverId) === "online",
      })),
      exportPage: (target: Page) => {
        void exportDotPage(target).catch(() =>
          notify("Could not export this page. Your draft is still here. DOTS_EXPORT_FAILED"),
        );
      },
      copyPageLink: (target: Page) => {
        void Clipboard.setStringAsync(buildBotsPageLink(target.spaceId, target.id)).then(
          () => notify("Page link copied. It opens on devices with this Space and page."),
          () => notify("Could not copy page link. DOTS_BACKUP_FAILED"),
        );
      },
      openChat,
      prepareChat,
      renderComposer: noComposer,
    }),
    [hosts, notify, openChat, prepareChat, statuses],
  );
  const syncTarget = useMemo(
    () =>
      space?.hostBinding
        ? {
            spaceId: space.id,
            serverId: space.hostBinding.serverId,
            hostSpaceId: space.hostBinding.spaceId ?? space.id,
          }
        : null,
    [space],
  );
  const select = useCallback(
    (id: string) =>
      repository.change((current) => ({
        ...current,
        tab: "spaces",
        selectedSpaceId: id,
        selectedPageId: null,
        query: "",
      })),
    [],
  );
  const create = useCallback(() => {
    const id = generateDraftId();
    if (repository.change((current) => addSpace(current, id))) setEditing(id);
  }, []);
  const settings = useCallback(() => space && setEditing(space.id), [space]);
  const closeEditing = useCallback(() => setEditing(null), []);
  const editingSpace = editing ? data.spaces.find((entry) => entry.id === editing) : undefined;
  return (
    <View style={local.root} testID="bots-next-spaces">
      <View style={local.bar}>
        {data.spaces.map((entry) => (
          <SpaceChip key={entry.id} space={entry} active={entry.id === space?.id} select={select} />
        ))}
        <Button size="sm" variant="ghost" onPress={create} testID="bots-next-space-new">
          {t("New Space")}
        </Button>
        <Button size="sm" variant="ghost" onPress={close} testID="bots-next-spaces-close">
          {t("Close")}
        </Button>
      </View>
      <ScrollView style={local.fill} contentContainerStyle={local.content}>
        {space ? (
          <View style={styles.section}>
            <BotsPageSyncStatus active actions={actions} target={syncTarget} />
            <SpaceBody
              space={space}
              page={page}
              editing={editingSpace}
              data={data}
              actions={actions}
              settings={settings}
              closeEditing={closeEditing}
            />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const local = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  bar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[1],
    padding: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: botsColor(theme, "border"),
  },
  fill: { flex: 1, minHeight: 0 },
  content: { padding: theme.spacing[3] },
}));
