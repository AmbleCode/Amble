import { useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import {
  takePendingLink,
  useOpenJoinedChat,
} from "@/features/conversations/workspace-share/intake";
import { JoinSharedChatModal } from "@/features/conversations/workspace-share/join-modal";
import { formatShareTime } from "@/features/conversations/workspace-share/model";
import type { SavedSharedChat } from "@/features/conversations/workspace-share/saved-chats";
import { useSavedSharedChats } from "@/features/conversations/workspace-share/use-saved-chats";
import { APP_LIBRARY_SEARCH_MIN_APPS } from "./app-library-layout";
import type { ClientPreviewBridge } from "./contracts";
import { canForgetSavedApp } from "./forget-saved-app";
import {
  SharedInventoryNotice,
  SharedInventoryRow,
  type SharedRowAction,
} from "./shared-inventory-row";

type Connection = Awaited<ReturnType<ClientPreviewBridge["connections"]>>[number];

export interface SharedInventoryProps {
  apps?: readonly Connection[];
  appsLoading?: boolean;
  appsError?: string | null;
  appsUnavailable?: boolean;
  appOpeningId?: string | null;
  onAppRefresh?(): void;
  onAppInvite?(): void;
  onAppOpen?(id: string): void;
  onAppAbout?(id: string): void;
  pinnedApps?: ReadonlySet<string>;
  onAppPin?(id: string): void;
  onAppForget?(id: string): void | Promise<void>;
  appForgettingId?: string | null;
}

function ReceivedChatRow({
  chat,
  removing,
  onOpen,
  onRemove,
}: {
  chat: SavedSharedChat;
  removing: boolean;
  onOpen(chat: SavedSharedChat): void;
  onRemove(id: string): void;
}) {
  const { t, i18n } = useTranslation();
  const { shareId, title, computerName, workspaceLabel, ended, expiresAt } = chat;
  const expired = ended === "expired" || expiresAt <= Date.now();
  const status =
    ended === "ended"
      ? t("sharedChat.endedTitle")
      : expired
        ? t("sharedChat.expiredTitle")
        : t("sharedChat.endsAt", { time: formatShareTime(expiresAt, i18n.language) });
  return (
    <SharedInventoryRow
      kind="chat"
      title={title}
      metadata={[computerName || workspaceLabel, t("sharedChat.accessLink"), status]}
      testID={`saved-shared-chat-${shareId}`}
      open={{
        label: t("sharedChat.open"),
        run: () => onOpen(chat),
        testID: `saved-shared-chat-open-${shareId}`,
      }}
      busy={removing}
      actions={[
        {
          label: t("sharedChat.remove"),
          testID: `saved-shared-chat-remove-${shareId}`,
          run: () => onRemove(shareId),
        },
      ]}
    />
  );
}

function ReceivedAppRow({ app, props }: { app: Connection; props: SharedInventoryProps }) {
  const { t } = useTranslation();
  const { connectionId: id } = app;
  const {
    onAppAbout,
    onAppPin,
    onAppForget,
    onAppOpen,
    pinnedApps,
    appOpeningId,
    appForgettingId,
  } = props;
  const pinned = pinnedApps?.has(id);
  const actions: SharedRowAction[] = [];
  if (onAppAbout) actions.push({ label: t("sharedInventory.about"), run: () => onAppAbout(id) });
  if (onAppPin)
    actions.push({
      label: t(pinned ? "sharedInventory.unpin" : "sharedInventory.pin"),
      run: () => onAppPin(id),
    });
  if (onAppForget && canForgetSavedApp(app))
    actions.push({
      label: t("sharedInventory.forget"),
      run: () => void onAppForget(id),
    });
  return (
    <SharedInventoryRow
      kind={app.nativePreview ? "preview" : "appAccess"}
      title={app.label}
      metadata={[
        t("sharedInventory.invitedDevices"),
        app.blocked ? t("sharedInventory.blocked") : "",
        pinned ? t("sharedInventory.pinned") : "",
      ]}
      busy={appOpeningId === id || appForgettingId === id}
      open={
        onAppOpen && !app.blocked
          ? { label: t("sharedChat.open"), run: () => onAppOpen(id) }
          : undefined
      }
      actions={actions}
      testID={`shared-app-row-${id}`}
    />
  );
}

function receivedNotices(
  t: TFunction,
  input: {
    waiting: boolean;
    failed: boolean;
    reload(): Promise<void>;
    removeError: boolean;
    noMatches: boolean;
    props: SharedInventoryProps;
  },
) {
  const { waiting, failed, reload, removeError, noMatches, props } = input;
  return [
    waiting && <SharedInventoryNotice key="loading" title={t("sharedInventory.loading")} loading />,
    failed && (
      <SharedInventoryNotice
        key="chats"
        title={t("sharedChat.loadError")}
        error
        action={{
          label: t("sharedChat.retry"),
          run: () => void reload(),
          testID: "shared-chats-retry",
        }}
      />
    ),
    props.appsError && (
      <SharedInventoryNotice
        key="apps"
        title={t("sharedInventory.appsError")}
        detail={props.appsError}
        error
        action={
          props.onAppRefresh ? { label: t("sharedChat.retry"), run: props.onAppRefresh } : undefined
        }
      />
    ),
    props.appsUnavailable && (
      <SharedInventoryNotice key="unavailable" title={t("sharedChat.appsUnavailable")} />
    ),
    removeError && (
      <SharedInventoryNotice key="remove" title={t("sharedInventory.removeError")} error />
    ),
    noMatches && <SharedInventoryNotice key="no-matches" title={t("sharedInventory.noMatches")} />,
  ].filter(Boolean);
}

export function SharedInventory(props: SharedInventoryProps) {
  const { apps = [], appsLoading, appsError, appsUnavailable, onAppInvite } = props;
  const { t } = useTranslation();
  const { chats, loaded, failed, reload, remove } = useSavedSharedChats();
  const openChat = useOpenJoinedChat();
  const [arrival] = useState(takePendingLink);
  const [joinOpen, setJoinOpen] = useState(arrival !== null);
  const [joinLink, setJoinLink] = useState(arrival ?? "");
  const [query, setQuery] = useState("");
  const [removeError, setRemoveError] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const total = chats.length + apps.length;
  const showSearch = total >= APP_LIBRARY_SEARCH_MIN_APPS || query.length > 0;
  const filter = query.trim().toLocaleLowerCase();
  const shownChats = chats.filter((chat) => chat.title.toLocaleLowerCase().includes(filter));
  const shownApps = apps.filter((app) => app.label.toLocaleLowerCase().includes(filter));
  const waiting = !loaded || Boolean(appsLoading);
  const empty = total === 0 && !waiting && !failed && !appsError;
  const noMatches = total > 0 && shownChats.length + shownApps.length === 0;
  const notices = receivedNotices(t, { waiting, failed, reload, removeError, noMatches, props });

  async function removeChat(id: string) {
    if (removing) return;
    setRemoving(id);
    setRemoveError(false);
    try {
      await remove(id);
    } catch {
      setRemoveError(true);
    } finally {
      setRemoving(null);
    }
  }

  function closeJoin() {
    setJoinOpen(false);
    setJoinLink("");
  }

  const inviteActions = (
    <>
      <Button variant="outline" onPress={() => setJoinOpen(true)} testID="shared-chats-join">
        {t("sharedChat.joinOption")}
      </Button>
      {onAppInvite ? (
        <Button variant="outline" onPress={onAppInvite} testID="app-library-add-invitation">
          {t("sharedInventory.addInvitation")}
        </Button>
      ) : null}
    </>
  );

  return (
    <SettingsSection title={t("sharedInventory.received")} flush testID="shared-received">
      {!empty ? <View style={styles.actions}>{inviteActions}</View> : null}
      {showSearch ? (
        <FormTextInput
          accessibilityLabel={t("sharedInventory.search")}
          placeholder={t("sharedInventory.search")}
          initialValue={query}
          onChangeText={setQuery}
          autoCorrect={false}
        />
      ) : null}
      <SettingsCard>
        {shownChats.map((chat) => (
          <ReceivedChatRow
            key={chat.shareId}
            chat={chat}
            removing={removing === chat.shareId}
            onOpen={openChat}
            onRemove={(id) => void removeChat(id)}
          />
        ))}
        {shownApps.map((app) => (
          <ReceivedAppRow key={app.connectionId} app={app} props={props} />
        ))}
        {empty ? (
          <SharedInventoryNotice
            title={t("sharedInventory.empty")}
            detail={t(
              appsUnavailable ? "sharedInventory.emptyChatsDetail" : "sharedInventory.emptyDetail",
            )}
          >
            {inviteActions}
          </SharedInventoryNotice>
        ) : null}
        {notices}
      </SettingsCard>
      <JoinSharedChatModal
        visible={joinOpen}
        initialLink={joinLink}
        onClose={closeJoin}
        onJoined={(chat) => {
          closeJoin();
          void reload();
          openChat(chat);
        }}
      />
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
