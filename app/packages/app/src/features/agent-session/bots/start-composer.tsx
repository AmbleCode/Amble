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
import type { ChatComputerMove } from "./computer-move/model";
import { botsComposerDraftOwner, loadBotsDraftContext, saveBotsDraftContext } from "./draft-policy";
import { botExtrasStore, withBotAdditions } from "./bot-extras";
import type { DotsSnapshot } from "./repository";
import type { DotsWorkspaceActions } from "./dot-home";
import type { SpecialistSettingsGroup } from "./dot-home";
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
  saveBot(): Promise<void>;
  onDestination(
    dotId: string,
    draftId: string,
    destination: NewWorkspaceConversationDestination,
  ): void;
  isCurrent(dotId: string): boolean;
  onChangeText(text: string): void;
  onOpenSettings?(group: SpecialistSettingsGroup): void;
  textRequest?: { key: string; text: string };
  onTextRequestApplied?(key: string): void;
  /** This composer writes the first message of a chat's continuation on another computer. */
  move?: ChatComputerMove;
}

function requireMovedHistory(
  move: ChatComputerMove | undefined,
  payload: MessagePayload,
  t: (key: string) => string,
) {
  if (!move || payload.attachments.some((entry) => entry.kind === "chat_history")) return;
  throw new Error(
    t("The earlier messages are not attached, so this was not sent. Choose the computer again."),
  );
}

/** A continuation keeps its chat's title and remembers which chat it continues. */
function chatRowStart(move: ChatComputerMove | undefined, payload: MessagePayload) {
  if (move) return { title: move.title, continues: move.continues };
  return { title: payload.text.trim().slice(0, 160) };
}

function startDestination(
  move: ChatComputerMove | undefined,
  movedTo: string | null,
  dot: Dot,
): string {
  if (move) return move.serverId;
  return (
    movedTo ??
    dot.modelBinding?.serverId ??
    dot.profileBinding?.serverId ??
    dot.computerBinding?.serverId ??
    ""
  );
}

function initializedComposer() {
  return true;
}

function botsComposerSettingsGroup(
  available: boolean,
  error: { message: string } | null | undefined,
): SpecialistSettingsGroup | null {
  if (!available || error?.message === "DOTS_PROFILE_UNAVAILABLE") return "models";
  if (error?.message === "BOT_CREATION_HOST_LINK_REQUIRED") return "spaces";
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
  saveBot: saveBots,
  onDestination,
  isCurrent,
  onChangeText,
  onOpenSettings,
  textRequest,
  onTextRequestApplied,
  move,
}: BotsStartComposerProps) {
  const { t } = useTranslation();
  const dotId = dot.id;
  // A computer chosen in the Bot's settings is where its next chat starts.
  const movedTo = (() => {
    const data = getSnapshot().data;
    return activeMove(dotId, data.chats, data.runsOn);
  })();
  // The host this Bot's next chat starts on. The chat link carries it from the moment the send is
  // accepted, so a create receipt that lands later can only confirm it.
  const destinationServerId = startDestination(move, movedTo, dot);
  // Starter tour: a chip fills the unsent composer; the person still sends it.
  const [starter, setStarter] = useState<{ key: string; text: string } | null>(null);
  const [offerStarters] = useState(() => showStarterTour(getSnapshot().data.chats, dotId));
  const starterSequence = useRef(0);
  const pickStarter = useCallback(
    (text: string) => {
      onChangeText(text);
      starterSequence.current += 1;
      setStarter({ key: `starter:${dotId}:${starterSequence.current}`, text });
    },
    [onChangeText, dotId],
  );
  const textRequestApplied = useCallback(
    (key: string) => {
      if (starter?.key === key) setStarter(null);
      else onTextRequestApplied?.(key);
    },
    [starter, onTextRequestApplied],
  );
  const [draftId] = useState(
    () =>
      move?.draftId ?? retainedComposerDraftId(dot, getSnapshot().data.chats) ?? generateDraftId(),
  );
  const [tabIds] = useState(() => [draftId]);
  const initialized = useFetchQuery({
    queryKey: ["bot-start-composer", draftId],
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
      requireMovedHistory(move, payload, t);
      const currentPage = page ? data.pages.find((row) => row.id === page.id) : null;
      if (page && (!currentPage || currentPage.revision !== page.revision))
        throw new Error("DOTS_CONTEXT_TARGET_CHANGED (page-revision)");
      const instructions = buildDotContext(currentDot, currentPage, data.taskSources?.[dotId]);
      await saveBots();
      // A draft already saved without additions keeps its saved text.
      const prepared = (await loadBotsDraftContext(draftId)) === instructions;
      await saveBotsDraftContext(
        draftId,
        prepared
          ? instructions
          : await withBotAdditions(botExtrasStore, {
              instructions,
              data,
              dotId,
              draftId,
              message: payload.text,
            }),
      );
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
                ...chatRowStart(move, payload),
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
    [getSnapshot, isCurrent, dotId, draftId, page, saveBots, change, destinationServerId, move, t],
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
    if (code === "BOT_CREATION_HOST_LINK_REQUIRED")
      notice = t(
        "Link an authorized Space to a computer or turn off optional capabilities in specialist settings. BOT_CREATION_HOST_LINK_REQUIRED",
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
    <ComposerPurposeProvider purpose="assistant">
      <WorkspaceComposerEditingSessionsProvider workspaceKey={`bot:${draftId}`} tabIds={tabIds}>
        <ComposerEditingScope tabId={draftId} targetKey={draftId}>
          <NewWorkspaceScreen
            presentation="library-chat"
            activePathname="/dots"
            isPresentationCurrent={current}
            onOpenConversation={receiveDestination}
            serverId={destinationServerId}
            draftId={draftId}
            composerHeader={
              offerStarters ? (
                <>
                  <StarterTour disabled={disabled} pick={pickStarter} />
                  {header}
                </>
              ) : (
                header
              )
            }
            composerSubmitDisabled={disabled}
            beforeSubmit={beforeSubmit}
            onChangeText={onChangeText}
            composerTextRequest={starter ?? textRequest}
            onComposerTextRequestApplied={textRequestApplied}
          />
        </ComposerEditingScope>
      </WorkspaceComposerEditingSessionsProvider>
    </ComposerPurposeProvider>
  );
}
