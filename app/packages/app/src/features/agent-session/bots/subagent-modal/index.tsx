import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { StyleSheet as NativeStyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import Archive from "lucide-react-native/icons/archive";
import Unlink from "lucide-react-native/icons/unlink";
import {
  AdaptiveModalSheet,
  SheetHeaderIconButton,
  SheetHeaderSubtitle,
  type SheetHeader,
} from "@/components/adaptive-modal-sheet";
import { SheetHostScope } from "@/components/ui/isolated-bottom-sheet-modal/host-scope";
import { ComposerPurposeProvider } from "@/composer/purpose";
import {
  ComposerEditingScope,
  WorkspaceComposerEditingSessionsProvider,
} from "@/composer/editing-session";
import { ReplySpeechProvider } from "@/features/voice/reply-speech";
import { ForkHiddenProvider } from "@/hooks/fork-chat-destination";
import { agentPanelRegistration } from "@/panels/agent-panel";
import { providerSubagentPanelRegistration } from "@/panels/provider-subagent-panel";
import {
  PaneFocusProvider,
  PaneProvider,
  createPaneFocusContextValue,
  type PaneContextValue,
} from "@/panels/pane-context";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isNative } from "@/constants/platform";
import { useSessionStore } from "@/stores/session-store";
import {
  SubagentOpenerContext,
  isKnownSubagent,
  type SubagentOpenTarget,
  type SubagentOpener,
} from "@/subagents/opener";
import { HideParentReturnContext } from "@/subagents/parent";
import { getProviderSubagentDescriptor } from "@/subagents/provider-index";
import { providerSubagentKey, useProviderSubagentStore } from "@/subagents/provider-store";
import { useArchiveProviderSubagent } from "@/subagents/use-archive-provider-subagent";
import { useArchiveSubagent } from "@/subagents/use-archive-subagent";
import { useDetachSubagent } from "@/subagents/use-detach-subagent";
import { useViewedAgent } from "@/timeline/use-viewed-agent";
import { workspaceRef } from "@/workspace/ref";
import type { WorkspaceTabTarget } from "@/workspace-tabs/model";
import { useBotsFileModal } from "../file-modal";

const AgentPanel = agentPanelRegistration.component;
const ProviderPanel = providerSubagentPanelRegistration.component;
const FOCUSED = createPaneFocusContextValue({ isWorkspaceFocused: true, isPaneFocused: true });
const EMPTY_STACK: SubagentOpenTarget[] = [];

function targetKey(target: SubagentOpenTarget): string {
  return target.kind === "agent"
    ? JSON.stringify([target.serverId, target.agentId])
    : JSON.stringify([target.serverId, target.parentAgentId, target.subagentId]);
}

interface ModalInput {
  serverId: string;
  /** The Bot chat's own agent; asking for it goes back to the chat. */
  agentId: string | null;
  workspaceId: string;
  basePane: PaneContextValue;
}

/**
 * A subagent opened from a Bot's chat shows in a modal over Bots, never in the workspace. It is the
 * same chat panel the workspace uses, so what the person can do there is what they can do here;
 * provider subagents stay read-only. The host still authorizes every action.
 */
export function useBotsSubagentModal(input: ModalInput) {
  const { serverId, agentId } = input;
  const owner = JSON.stringify([serverId, agentId]);
  const [state, setState] = useState({ owner, stack: EMPTY_STACK });
  const stack = state.owner === owner ? state.stack : EMPTY_STACK;
  const hasModal = useRef(false);
  hasModal.current = stack.length > 0;

  const close = useCallback(() => setState({ owner, stack: EMPTY_STACK }), [owner]);
  const back = useCallback(
    () => setState((current) => ({ owner, stack: current.stack.slice(0, -1) })),
    [owner],
  );
  const opener = useCallback<SubagentOpener>(
    (target) => {
      console.log(`MODALDBG opener ${JSON.stringify(target)}`);
      if (target.kind === "agent") {
        if (target.serverId === serverId && target.agentId === agentId) {
          const wasOpen = hasModal.current;
          close();
          return wasOpen;
        }
        if (!target.listed && !isKnownSubagent(target.serverId, target.agentId)) return false;
      }
      setState((current) => {
        const previous = current.owner === owner ? current.stack : EMPTY_STACK;
        // Asking for one already underneath goes back to it instead of stacking a second copy.
        const at = previous.findIndex((entry) => targetKey(entry) === targetKey(target));
        return { owner, stack: [...(at < 0 ? previous : previous.slice(0, at)), target] };
      });
      return true;
    },
    [agentId, close, owner, serverId],
  );

  const target = stack.at(-1);
  const sheet = target ? (
    <SubagentSheet
      key={targetKey(target)}
      {...input}
      target={target}
      opener={opener}
      onBack={stack.length > 1 ? back : undefined}
      // Dropping the top one returns to the subagent it was opened from, or closes the modal.
      onGone={back}
      onClose={close}
    />
  ) : null;
  return { opener, isOpen: target !== undefined, modal: sheet };
}

/** Where the subagent runs and whether it still exists or has been archived. */
function useSubagentFacts(target: SubagentOpenTarget) {
  const ownerId = target.kind === "agent" ? target.agentId : target.parentAgentId;
  const workspaceId = useSessionStore((state) => {
    const session = state.sessions[target.serverId];
    const agent = session?.agents?.get(ownerId) ?? session?.agentDetails?.get(ownerId);
    return agent?.workspaceId ?? null;
  });
  const archived = useSessionStore((state) => {
    if (target.kind !== "agent") return false;
    const session = state.sessions[target.serverId];
    const agent =
      session?.agents?.get(target.agentId) ?? session?.agentDetails?.get(target.agentId);
    return Boolean(agent?.archivedAt);
  });
  const providerStatus = useProviderSubagentStore((state) =>
    target.kind === "provider"
      ? (getProviderSubagentDescriptor(
          state.descriptors,
          providerSubagentKey(target.serverId, target.parentAgentId, target.subagentId),
        )?.status ?? null)
      : null,
  );
  return { workspaceId, archived, providerStatus };
}

function SubagentSheet({
  serverId,
  workspaceId: chatWorkspaceId,
  basePane,
  target,
  opener,
  onBack,
  onGone,
  onClose,
}: ModalInput & {
  target: SubagentOpenTarget;
  opener: SubagentOpener;
  onBack?: () => void;
  onGone: () => void;
  onClose: () => void;
}) {
  const facts = useSubagentFacts(target);
  const workspaceId = facts.workspaceId ?? (target.serverId === serverId ? chatWorkspaceId : "");

  // Archiving (from here or anywhere else) takes the subagent's chat away, as it does its tab.
  const wasLive = useRef(false);
  const gone =
    target.kind === "agent" ? facts.archived : wasLive.current && facts.providerStatus === null;
  useEffect(() => {
    if (gone && wasLive.current) onGone();
    else if (target.kind === "agent" ? !facts.archived : facts.providerStatus !== null) {
      wasLive.current = true;
    }
  }, [facts.archived, facts.providerStatus, gone, onGone, target.kind]);

  const paneTarget = useMemo<WorkspaceTabTarget>(
    () =>
      target.kind === "agent"
        ? { kind: "agent", agentId: target.agentId }
        : {
            kind: "provider_subagent",
            parentAgentId: target.parentAgentId,
            subagentId: target.subagentId,
          },
    [target],
  );
  const tabId = `${basePane.tabId}:subagent:${targetKey(target)}`;
  const openTab = useCallback(
    (next: WorkspaceTabTarget) => {
      if (next.kind === "provider_subagent") {
        opener({
          kind: "provider",
          serverId: target.serverId,
          parentAgentId: next.parentAgentId,
          subagentId: next.subagentId,
        });
        return;
      }
      if (next.kind === "agent") {
        opener({
          kind: "agent",
          serverId: target.serverId,
          agentId: next.agentId,
          listed: true,
        });
        return;
      }
      // Browser, terminal and files open beside the Bot's chat, which this modal covers.
      onClose();
      basePane.openTab(next);
    },
    [basePane, onClose, opener, target.serverId],
  );
  const [paneState, setPaneState] = useState<JsonValue>();
  const childPane = useMemo<PaneContextValue>(
    () => ({
      ...basePane,
      workspace: workspaceRef(target.serverId, workspaceId),
      tabId,
      target: paneTarget,
      state: paneState,
      openTab,
      openPreferredTarget: openTab,
      openTargetToSide: openTab,
      closeCurrentTab: onBack ?? onClose,
      retargetCurrentTab: openTab,
      setCurrentTabState: setPaneState,
      revealWorkspaceSupportingView: undefined,
    }),
    [
      basePane,
      onBack,
      onClose,
      openTab,
      paneState,
      paneTarget,
      tabId,
      target.serverId,
      workspaceId,
    ],
  );
  const fileModal = useBotsFileModal({
    serverId: target.serverId,
    workspaceId,
    basePane: childPane,
  });
  const pane = useMemo<PaneContextValue>(
    () => ({
      ...childPane,
      openFileInWorkspace: fileModal.open,
    }),
    [childPane, fileModal.open],
  );

  useViewedAgent({
    sourceId: `bots-subagent:${tabId}`,
    serverId: target.serverId,
    agentId: target.kind === "agent" ? target.agentId : null,
  });
  const header = useSubagentHeader(target, facts, onBack);
  const tabIds = useMemo(() => [tabId], [tabId]);
  // A wide native screen draws sheets at the app root, outside the providers a chat needs.
  // Hosting this one here keeps them. Phones and the web already keep them.
  const compact = useIsCompactFormFactor();
  const hostSheet = (content: ReactElement) =>
    isNative && !compact ? (
      <SheetHostScope style={NativeStyleSheet.absoluteFill}>{content}</SheetHostScope>
    ) : (
      content
    );

  return (
    <>
      {hostSheet(
        <AdaptiveModalSheet
          visible
          onClose={onClose}
          header={header}
          desktopMaxWidth={960}
          desktopHeight="85%"
          scrollable={false}
          bodyStyle={styles.body}
          testID="bots-subagent-modal"
        >
          <SubagentChat
            kind={target.kind}
            serverId={target.serverId}
            sessionKey={targetKey(target)}
            tabIds={tabIds}
            paneTarget={paneTarget}
            pane={pane}
            opener={opener}
          />
        </AdaptiveModalSheet>,
      )}
      {fileModal.modal}
    </>
  );
}

interface SubagentChatProps {
  kind: SubagentOpenTarget["kind"];
  serverId: string;
  sessionKey: string;
  /** The one tab this chat is, for its draft and editing session. */
  tabIds: string[];
  paneTarget: WorkspaceTabTarget;
  pane: PaneContextValue;
  opener: SubagentOpener;
}

/** A native sheet renders outside this screen, so the chat's providers come with it. */
function SubagentChat({ opener, ...chat }: SubagentChatProps) {
  return (
    <View style={styles.body}>
      <SubagentOpenerContext.Provider value={opener}>
        <ForkHiddenProvider value>
          <ComposerPurposeProvider purpose="workspace">
            <ReplySpeechProvider autoRead={false} serverId={chat.serverId}>
              <SubagentPane {...chat} />
            </ReplySpeechProvider>
          </ComposerPurposeProvider>
        </ForkHiddenProvider>
      </SubagentOpenerContext.Provider>
    </View>
  );
}

function SubagentPane({
  kind,
  sessionKey,
  tabIds,
  paneTarget,
  pane,
}: Omit<SubagentChatProps, "opener" | "serverId">) {
  return (
    <WorkspaceComposerEditingSessionsProvider
      workspaceKey={`bot-subagent:${sessionKey}`}
      tabIds={tabIds}
    >
      <ComposerEditingScope tabId={pane.tabId} targetKey={JSON.stringify(paneTarget)}>
        <PaneProvider value={pane}>
          <PaneFocusProvider value={FOCUSED}>
            <HideParentReturnContext value>
              {kind === "agent" ? <AgentPanel /> : <ProviderPanel />}
            </HideParentReturnContext>
          </PaneFocusProvider>
        </PaneProvider>
      </ComposerEditingScope>
    </WorkspaceComposerEditingSessionsProvider>
  );
}

/** Title, the way back, and the subagent list's own actions for this one. */
function useSubagentHeader(
  target: SubagentOpenTarget,
  facts: ReturnType<typeof useSubagentFacts>,
  onBack: (() => void) | undefined,
): SheetHeader {
  const { t } = useTranslation();
  // The key on the sheet keeps the target's kind, and so this hook, fixed for its lifetime.
  const descriptor =
    target.kind === "agent"
      ? agentPanelRegistration.useDescriptor({ kind: "agent", agentId: target.agentId }, {
          serverId: target.serverId,
        } as never)
      : providerSubagentPanelRegistration.useDescriptor(
          {
            kind: "provider_subagent",
            parentAgentId: target.parentAgentId,
            subagentId: target.subagentId,
          },
          { serverId: target.serverId } as never,
        );
  const archive = useArchiveSubagent();
  const detach = useDetachSubagent();
  const archiveProvider = useArchiveProviderSubagent(target.serverId);
  const canDetach = useSessionStore(
    (state) => state.sessions[target.serverId]?.serverInfo?.features?.agentDetach === true,
  );
  const isChild = useSessionStore(() =>
    target.kind === "agent" ? isKnownSubagent(target.serverId, target.agentId) : true,
  );
  const finished = facts.providerStatus !== null && facts.providerStatus !== "running";
  const label = descriptor.label;
  return useMemo<SheetHeader>(() => {
    const managed = target.kind === "agent" && isChild && !facts.archived ? target : null;
    return {
      title: label || t("common.states.loading"),
      subtitle: descriptor.subtitle ? (
        <SheetHeaderSubtitle text={descriptor.subtitle} />
      ) : undefined,
      back: onBack ? { onPress: onBack } : undefined,
      actions: (
        <>
          {managed && canDetach ? (
            <SheetHeaderIconButton
              icon={Unlink}
              label={t("subagents.detachAction", { label })}
              onPress={() => detach(managed)}
              testID="bots-subagent-detach"
            />
          ) : null}
          {managed || (target.kind === "provider" && finished) ? (
            <SheetHeaderIconButton
              icon={Archive}
              label={t("subagents.archiveAction", { label })}
              onPress={() => {
                if (managed) archive(managed);
                else if (target.kind === "provider") {
                  archiveProvider(target.parentAgentId, target.subagentId);
                }
              }}
              testID="bots-subagent-archive"
            />
          ) : null}
        </>
      ),
    };
  }, [
    archive,
    archiveProvider,
    canDetach,
    descriptor.subtitle,
    detach,
    facts.archived,
    finished,
    isChild,
    label,
    onBack,
    t,
    target,
  ]);
}

const styles = StyleSheet.create({
  body: { flex: 1, minHeight: 360 },
});
