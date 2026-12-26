// Spaces in the new Bots layout: the person's Spaces, each Space's pages, one page open for
// reading and editing, and a page's chat. It is Amble's own library and page document (the ones
// the current layout mounts), over the same device Bots store and the same guarded page actions, so
// pages are created, saved, shared, synced between computers and exported exactly as before.
import * as Clipboard from "expo-clipboard";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import Plus from "lucide-react-native/icons/plus";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { generateDraftId } from "@/stores/draft-keys";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeConnectionStatuses,
} from "@/runtime/host-runtime";
import { addSpace } from "../actions";
import { openBotsSourceConversation } from "../conversation";
import { dotsRepository as repository } from "../device-store";
import type { DotsWorkspaceActions } from "../dot-home";
import { exportDotPage } from "../export";
import { useBotsStrings } from "../kit/strings";
import { botsColor } from "../kit/tokens";
import {
  buildBotsPageLink,
  type BotsProvenance,
  type DotChat,
  type DotsData,
  type Page,
  type Space,
} from "../model";
import { flushBotsPageBeforeLeaving } from "../page-sync";
import { BotsPageSyncStatus } from "../page-sync-status";
import { SpaceLibrary, SpaceSettings, PageDocument } from "../space-workspace";
import { framePageActions } from "./bot-removal";
import {
  continuePageChat as continuePageChatWith,
  pageChatFailure,
  preparePageChat,
  type PageChatFailure,
} from "./page-chat";
import { useChordsStyles } from "../styles";

export interface SpacesPlaceProps {
  data: DotsData;
  hosts: readonly { serverId: string; label: string; available?: boolean }[];
  notify(message: string): void;
  /** Shows a chat in its Bot's place beside the column. */
  openChat(chat: DotChat): void;
  /** Closes what this place is shown in, before the app goes to another screen. */
  leave(): void;
}

/** What a page chat that cannot start or continue tells the person; each is a kit phrase. */
const PAGE_CHAT_WORDS = {
  limit:
    "The 512 saved chat links are full. Clear chat links in Bots settings to start another. Existing conversations stay in History.",
  source: "Enter a complete http or https source URL. Your task is still here.",
  "model-unavailable":
    "The saved model is unavailable. Connect its computer or choose an available model in the Bot's settings. Your task is still here.",
  "profile-unavailable":
    "The saved profile is unavailable. Connect its computer or choose an available profile in the Bot's settings. Your task is still here.",
  "host-link":
    "Link an authorized Space to a computer before preparing a chat with optional capabilities. Existing pages stay private until explicitly shared.",
  failed: "Could not prepare the chat. Your task is still here. Resolve saving before retrying.",
  stage: "Could not add the current page. Your task is still here. Resolve saving before retrying.",
} as const satisfies Record<PageChatFailure | "stage", string>;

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
  // Only the active tab is in the Tab order; the arrow keys move between tabs.
  // React Native's Pressable props do not type `tabIndex`, but react-native-web passes it
  // through to the DOM element, which is what a roving tab stop needs on the web.
  const web = { tabIndex: active ? 0 : -1 } as unknown as React.ComponentProps<typeof Button>;
  return (
    <Button
      {...web}
      size="sm"
      variant={active ? "secondary" : "ghost"}
      onPress={press}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      testID={`bots-next-space-${space.id}`}
    >
      {space.name || t("Space")}
    </Button>
  );
}

/** Arrow, Home and End keys move between the Space tabs, as a tablist does. */
function moveBetweenTabs(event: { key: string; currentTarget: unknown; preventDefault(): void }) {
  const list = event.currentTarget as HTMLElement | null;
  if (!list?.querySelectorAll) return;
  const tabs = [...list.querySelectorAll<HTMLElement>('[role="tab"]')];
  const at = tabs.findIndex((tab) => tab === document.activeElement);
  if (at < 0 || tabs.length === 0) return;
  const next =
    event.key === "ArrowRight"
      ? (at + 1) % tabs.length
      : event.key === "ArrowLeft"
        ? (at - 1 + tabs.length) % tabs.length
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? tabs.length - 1
            : -1;
  if (next < 0) return;
  event.preventDefault();
  tabs[next].focus();
  tabs[next].click();
}

function SpaceBody({
  space,
  page,
  editing,
  data,
  actions,
  settings,
  closeEditing,
  compact,
}: {
  space: Space;
  page: Page | undefined;
  editing: Space | undefined;
  data: DotsData;
  actions: DotsWorkspaceActions;
  settings(): void;
  closeEditing(): void;
  compact: boolean;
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
    return (
      <PageDocument key={page.id} page={page} data={data} actions={actions} compact={compact} />
    );
  return (
    <SpaceLibrary key={space.id} space={space} data={data} actions={actions} settings={settings} />
  );
}

export function SpacesPlace({ data, hosts, notify, openChat, leave }: SpacesPlaceProps) {
  const { t } = useBotsStrings();
  const styles = useChordsStyles();
  const compact = useIsCompactFormFactor();
  const [editing, setEditing] = useState<string | null>(null);
  const statuses = useHostRuntimeConnectionStatuses(hosts.map((host) => host.serverId));
  const space = data.spaces.find((entry) => entry.id === data.selectedSpaceId) ?? data.spaces[0];
  const page = data.pages.find(
    (entry) => entry.id === data.selectedPageId && entry.spaceId === space?.id,
  );
  // Starting a page's chat prepares a draft with the page staged, the Bot's request, model or profile
  // intent and the chat's page link, then opens that chat in its Bot's place with nothing sent.
  const preparing = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const prepareChat = useCallback<DotsWorkspaceActions["prepareChat"]>(
    async (dot, task, target) => {
      if (preparing.current) return;
      preparing.current = true;
      try {
        const result = await preparePageChat(dot, task, target);
        if (result === "limit") notify(t(PAGE_CHAT_WORDS.limit));
        else if (alive.current) openChat(result);
      } catch (error) {
        notify(t(PAGE_CHAT_WORDS[pageChatFailure(error)]));
      } finally {
        preparing.current = false;
      }
    },
    [notify, openChat, t],
  );
  // A page chat that exists: the page as it is now goes into that chat's unsent message first.
  const continueChat = useCallback<NonNullable<DotsWorkspaceActions["continuePageChat"]>>(
    async (chat, dot, target, task) => {
      if (preparing.current) return;
      preparing.current = true;
      try {
        await continuePageChatWith(chat, dot, target, task, () => alive.current);
        if (alive.current) openChat(chat);
      } catch {
        notify(t(PAGE_CHAT_WORDS.stage));
      } finally {
        preparing.current = false;
      }
    },
    [notify, openChat, t],
  );
  // "Open the chat that made this": a Bot's own chat opens in its Bot's place, any other one where
  // it ran, found through its computer and never by title.
  const openSource = useCallback(
    async (source: BotsProvenance) => {
      const linked = repository
        .getSnapshot()
        .data.chats.find(
          (chat) => chat.serverId === source.serverId && chat.agentId === source.agentId,
        );
      if (linked) {
        openChat(linked);
        return;
      }
      const saved = await flushBotsPageBeforeLeaving({
        flush: repository.flush,
        getSnapshot: repository.getSnapshot,
        isCurrent: () => alive.current,
      });
      if (!saved) {
        notify(
          t("Couldn't save your Bots changes yet. Your drafts are kept. Try again in a moment."),
        );
        return;
      }
      const runtime = getHostRuntimeStore();
      const result = await openBotsSourceConversation(source, {
        hasDraft: () => false,
        openDraft: () => undefined,
        getClient: (serverId) => runtime.getClient(serverId),
        isConnected: (serverId) => isHostRuntimeConnected(runtime.getSnapshot(serverId)),
        isCurrent: () => alive.current,
        navigate: (target) => {
          leave();
          navigateToWorkspace(target);
        },
      });
      if (result === "unavailable")
        notify(t("Source conversation is unavailable. Reconnect its computer and try again."));
    },
    [leave, notify, openChat, t],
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
      continuePageChat: continueChat,
      openSource: (source) => void openSource(source),
      renderComposer: noComposer,
    }),
    [continueChat, hosts, notify, openChat, openSource, prepareChat, statuses],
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
        <View
          accessibilityRole="tablist"
          accessibilityLabel={t("Spaces")}
          style={local.tabs}
          {...{ onKeyDown: moveBetweenTabs }}
        >
          {data.spaces.map((entry) => (
            <SpaceChip
              key={entry.id}
              space={entry}
              active={entry.id === space?.id}
              select={select}
            />
          ))}
        </View>
        <View style={local.actions} testID="bots-next-space-actions">
          <Button
            size="sm"
            variant="outline"
            leftIcon={Plus}
            onPress={create}
            testID="bots-next-space-new"
          >
            {t("New Space")}
          </Button>
        </View>
      </View>
      {/* The sheet around this place scrolls it and has the one Close button. */}
      <View style={[local.content, compact && local.contentCompact]}>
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
              compact={compact}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const local = StyleSheet.create((theme) => ({
  root: { flexGrow: 1, backgroundColor: botsColor(theme, "background") },
  bar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingBottom: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: botsColor(theme, "border"),
  },
  tabs: {
    flexShrink: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  // Right-aligned, and still right-aligned when it wraps below the tabs.
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    marginLeft: "auto",
  },
  content: { padding: theme.spacing[3] },
  // The sheet already insets its body, so a phone keeps the width for the pages.
  contentCompact: { paddingHorizontal: 0 },
}));
