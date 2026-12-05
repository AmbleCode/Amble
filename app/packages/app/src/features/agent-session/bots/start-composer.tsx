import { useCallback, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useFetchQuery } from "@/data/query";
import { Button } from "@/components/ui/button";
import {
  NewWorkspaceScreen,
  type NewWorkspaceConversationDestination,
} from "@/screens/new-workspace-screen";
import { generateDraftId } from "@/stores/draft-keys";
import {
  ComposerEditingScope,
  WorkspaceComposerEditingSessionsProvider,
} from "@/composer/editing-session";
import type { MessagePayload } from "@/composer/types";
import { ComposerPurposeProvider } from "@/composer/purpose";
import { styles } from "./styles";
import { buildDotContext, effectiveBotsPolicy, type Dot, type Page } from "./model";
import { retainedComposerDraftId } from "./composer-draft";
import { activeMove } from "./computer/resolve-computer";
import { botsComposerDraftOwner, saveBotsDraftContext } from "./draft-policy";
import type { DotsSnapshot } from "./repository";
import type { DotsWorkspaceActions } from "./dot-home";
import type { SpecialistSettingsGroup } from "./dot-home";
import { MentionSuggestions, useComposerMentions } from "./mentions";
import { StarterTour, showStarterTour } from "./starter-tour";

export interface BotsStartComposerProps {
  dot: Dot;
  page: Page | null;
  header: ReactNode;
  disabled: boolean;
  available: boolean;
  prepareChat: DotsWorkspaceActions["prepareChat"];
  getSnapshot(): DotsSnapshot;
  change: DotsWorkspaceActions["change"];
  saveSong(): Promise<void>;
  onDestination(
    dotId: string,
    draftId: string,
    destination: NewWorkspaceConversationDestination,
  ): void;
  isCurrent(dotId: string): boolean;
  onChangeText(text: string): void;
  onOpenSettings?(group: SpecialistSettingsGroup): void;
  /** A project Coordinator's model is changed from its Bot panel, not from the composer. */
  hideModelControls?: boolean;
  textRequest?: { key: string; text: string };
  onTextRequestApplied?(key: string): void;
}

function initializedComposer() {
  return true;
}

function botsComposerSettingsGroup(
  available: boolean,
  error: { message: string } | null | undefined,
): SpecialistSettingsGroup | null {
  if (!available || error?.message === "DOTS_PROFILE_UNAVAILABLE") return "models";
  if (error?.message === "SONG_CREATION_HOST_LINK_REQUIRED") return "spaces";
  return null;
}

/** Shares the first-send editor with normal chat; initialization never dispatches. */
export function BotsStartComposer({
  dot,
  page,
  header,
  disabled,
  available,
  prepareChat,
  getSnapshot,
  change,
  saveSong: saveBots,
  onDestination,
  isCurrent,
  onChangeText,
  onOpenSettings,
  hideModelControls,
  textRequest,
  onTextRequestApplied,
}: BotsStartComposerProps) {
  const { t } = useTranslation();
  const dotId = dot.id;
  // A computer chosen in the Bot's settings is where its next chat starts.
  const movedTo = (() => {
    const data = getSnapshot().data;
    return activeMove(dotId, data.chats, data.runsOn);
  })();
  const mention = useComposerMentions({ dotId, onChangeText, textRequest, onTextRequestApplied });
  const { guardSubmit } = mention;
  // The host this Bot's next chat starts on. The chat link carries it from the moment the send is
  // accepted, so a create receipt that lands later can only confirm it.
  const destinationServerId =
    movedTo ??
    dot.modelBinding?.serverId ??
    dot.profileBinding?.serverId ??
    dot.computerBinding?.serverId ??
    "";
  // Starter tour: a chip fills the unsent composer; the person still sends it.
  const [starter, setStarter] = useState<{ key: string; text: string } | null>(null);
  const [offerStarters] = useState(() => showStarterTour(getSnapshot().data.chats, dotId));
  const starterSequence = useRef(0);
  const mentionChange = mention.onChangeText;
  const pickStarter = useCallback(
    (text: string) => {
      mentionChange(text);
      starterSequence.current += 1;
      setStarter({ key: `starter:${dotId}:${starterSequence.current}`, text });
    },
    [mentionChange, dotId],
  );
  const mentionApplied = mention.onTextRequestApplied;
  const textRequestApplied = useCallback(
    (key: string) => {
      if (starter?.key === key) setStarter(null);
      else mentionApplied(key);
    },
    [starter, mentionApplied],
  );
  const [draftId] = useState(
    () => retainedComposerDraftId(dot, getSnapshot().data.chats) ?? generateDraftId(),
  );
  const [tabIds] = useState(() => [draftId]);
  const initialized = useFetchQuery({
    queryKey: ["song-start-composer", draftId],
    queryFn: async () => {
      const owner = await botsComposerDraftOwner(dot, draftId);
      await prepareChat(owner, getSnapshot().data.tasks[dotId] ?? "", page, {
        draftId,
        initializeOnly: true,
      });
      return true;
    },
    dataShape: "value",
    immutableWhen: initializedComposer,
    enabled: available,
    retry: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });
  const current = useCallback(() => isCurrent(dotId), [isCurrent, dotId]);
  const beforeSubmit = useCallback(
    async (payload: MessagePayload) => {
      const data = getSnapshot().data;
      const currentDot = data.dots.find((row) => row.id === dotId);
      if (!isCurrent(dotId)) throw new Error("DOTS_CONTEXT_TARGET_CHANGED (not-current)");
      if (!currentDot || currentDot.composerDraftId !== draftId)
        throw new Error("DOTS_CONTEXT_TARGET_CHANGED (draft-mismatch)");
      if (!payload.text.trim()) throw new Error("DOTS_CHAT_INVALID");
      guardSubmit(payload.text);
      const currentPage = page ? data.pages.find((row) => row.id === page.id) : null;
      if (page && (!currentPage || currentPage.revision !== page.revision))
        throw new Error("DOTS_CONTEXT_TARGET_CHANGED (page-revision)");
      const instructions = buildDotContext(currentDot, currentPage, data.taskSources?.[dotId]);
      await saveBots();
      await saveBotsDraftContext(draftId, instructions);
      if (!getSnapshot().data.chats.some((chat) => chat.draftId === draftId)) {
        if (
          !change((snapshot) => ({
            ...snapshot,
            chats: [
              ...snapshot.chats,
              {
                draftId,
                dotId,
                pageId: currentPage?.id ?? null,
                title: payload.text.trim().slice(0, 160),
                createdAt: Date.now(),
                serverId: destinationServerId || null,
                workspaceId: null,
                agentId: null,
                ...(currentPage ? { pageRevision: currentPage.revision } : {}),
                policy: effectiveBotsPolicy(snapshot, currentDot),
              },
            ],
          }))
        )
          throw new Error("DOTS_CHAT_LIMIT");
        await saveBots();
      }
    },
    [
      getSnapshot,
      isCurrent,
      dotId,
      draftId,
      page,
      saveBots,
      change,
      guardSubmit,
      destinationServerId,
    ],
  );
  const receiveDestination = useCallback(
    (destination: NewWorkspaceConversationDestination) =>
      onDestination(dotId, draftId, destination),
    [onDestination, dotId, draftId],
  );
  const { refetch } = initialized;
  const retry = useCallback(() => {
    void refetch();
  }, [refetch]);
  const settingsGroup = botsComposerSettingsGroup(available, initialized.error);
  const openSettings = useCallback(() => {
    if (settingsGroup) onOpenSettings?.(settingsGroup);
  }, [settingsGroup, onOpenSettings]);
  let notice = t("Loading composer...");
  if (!available)
    notice = t(
      "Connect this specialist's computer or choose a different profile in specialist settings.",
    );
  else if (initialized.isError) {
    const code = initialized.error.message;
    notice = t("Could not load the composer. Your task is saved. DOTS_COMPOSER_UNAVAILABLE");
    if (code === "SONG_CREATION_HOST_LINK_REQUIRED")
      notice = t(
        "Link an authorized Space to a computer or turn off optional capabilities in specialist settings. SONG_CREATION_HOST_LINK_REQUIRED",
      );
    else if (code === "DOTS_PROFILE_UNAVAILABLE")
      notice = t(
        "Connect this specialist's computer or choose a different profile in specialist settings. DOTS_PROFILE_UNAVAILABLE",
      );
    else if (code) notice = `${notice} (${code})`;
  }
  if (!initialized.isSuccess)
    return (
      <View style={styles.section}>
        <Text accessibilityRole={initialized.isError ? "alert" : undefined} style={styles.muted}>
          {notice}
        </Text>
        {settingsGroup && onOpenSettings && (
          <Button variant="outline" onPress={openSettings}>
            {t("Open specialist settings")}
          </Button>
        )}
        {initialized.isError && (
          <Button variant="outline" onPress={retry}>
            {t("Retry composer")}
          </Button>
        )}
      </View>
    );
  return (
    <ComposerPurposeProvider purpose="assistant" hideModelControls={hideModelControls}>
      <WorkspaceComposerEditingSessionsProvider workspaceKey={`song:${draftId}`} tabIds={tabIds}>
        <ComposerEditingScope tabId={draftId} targetKey={draftId}>
          <MentionSuggestions bots={mention.suggestions} pick={mention.pick} />
          {offerStarters && <StarterTour disabled={disabled} pick={pickStarter} />}
          <NewWorkspaceScreen
            presentation="library-chat"
            activePathname="/dots"
            isPresentationCurrent={current}
            onOpenConversation={receiveDestination}
            serverId={destinationServerId}
            draftId={draftId}
            composerHeader={header}
            composerSubmitDisabled={disabled}
            beforeSubmit={beforeSubmit}
            onChangeText={mention.onChangeText}
            composerTextRequest={starter ?? mention.textRequest}
            onComposerTextRequestApplied={textRequestApplied}
          />
        </ComposerEditingScope>
      </WorkspaceComposerEditingSessionsProvider>
    </ComposerPurposeProvider>
  );
}
