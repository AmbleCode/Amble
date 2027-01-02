// Ties the computer selector to a Bot's shown chat: an unsent chat simply starts on the picked
// computer, and a chat that exists is continued there (see ./model.ts).
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  buildDraftWorkspaceAttachmentScopeKey,
  useWorkspaceAttachmentsStore,
} from "@/attachments/workspace-attachments-store";
import { fetchProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { hostDisplayName } from "@/types/host-connection";
import { getHostRuntimeStore, isHostRuntimeConnected, useHosts } from "@/runtime/host-runtime";
import { generateDraftId } from "@/stores/draft-keys";
import { useSessionStore } from "@/stores/session-store";
import { moveBotToComputer } from "../actions";
import { isBotMove } from "../bot-move/model";
import { resolveDotComputerServerId } from "../computer/resolve-computer";
import { dotsRepository as repository } from "../device-store";
import type { Dot, DotChat, DotsData } from "../model";
import {
  cancelComputerMove,
  checkComputerMove,
  MOVE_PROBLEM_TEXT,
  type ChatComputerMove,
  type ComputerMovePorts,
  type ComputerMoveProblem,
} from "./model";
import { ChatComputerSelector, ComputerMoveNotice, ComputerMoveProblemLine } from "./view";

function client(serverId: string) {
  const found = getHostRuntimeStore().getClient(serverId);
  if (!found) throw new Error("HOST_UNAVAILABLE");
  return found;
}

/** The real computers behind `checkComputerMove`; a read history is staged on the new draft. */
function movePorts(serverId: string, agentId: string, draftId: string): ComputerMovePorts {
  return {
    online: (id) => isHostRuntimeConnected(getHostRuntimeStore().getSnapshot(id)),
    busy: () => {
      const agent = useSessionStore.getState().sessions[serverId]?.agents.get(agentId);
      return agent?.status === "running" || Boolean(agent?.pendingPermissions?.length);
    },
    hasModel: async (id) => {
      const catalog = await fetchProvidersSnapshot({
        client: client(id),
        serverId: id,
        cwd: null,
      });
      return catalog.entries.some(
        (entry) => entry.enabled && (entry.status === "ready" || entry.status === "loading"),
      );
    },
    readHistory: async (from, agent) => {
      const payload = await client(from).buildAgentForkContext(agent);
      if (!payload.attachment) throw new Error("FORK_CONTEXT_MISSING");
      useWorkspaceAttachmentsStore.getState().setWorkspaceAttachments({
        scopeKey: buildDraftWorkspaceAttachmentScopeKey(draftId),
        attachments: [
          {
            kind: "chat_history",
            id: `chat_history:${draftId}`,
            attachment: payload.attachment,
            source: {
              serverId: from,
              agentId: agent,
              boundaryMessageId: payload.boundaryMessageId,
              boundaryCursor: payload.boundaryCursor,
              itemCount: payload.itemCount,
            },
          },
        ],
      });
    },
  };
}

function discard(draftId: string) {
  repository.change((current) => cancelComputerMove(current, draftId));
  useWorkspaceAttachmentsStore.getState().setWorkspaceAttachments({
    scopeKey: buildDraftWorkspaceAttachmentScopeKey(draftId),
    attachments: [],
  });
}

/** An unsent chat has nothing to carry: it starts on the picked computer, on a fresh draft. */
function startElsewhere(data: DotsData, dotId: string, serverId: string): DotsData {
  const moved = moveBotToComputer(data, dotId, serverId, Date.now());
  return {
    ...moved,
    dots: moved.dots.map((dot) => {
      if (dot.id !== dotId) return dot;
      const { composerDraftId: _held, ...rest } = dot;
      return rest;
    }),
  };
}

/** The computer the selector shows, or null while the shown chat has none yet. */
function selectorServerId(
  data: DotsData,
  dot: Dot,
  shownDraftId: string | null,
  linkedChat: DotChat | null,
): string | null {
  if (shownDraftId !== null) return linkedChat?.serverId ?? null;
  return resolveDotComputerServerId(dot, data.chats, data.runsOn) ?? "";
}

function showsComputerSelector(
  enabled: boolean,
  moving: { draftId: string } | null,
  hostCount: number,
  current: string | null,
): boolean {
  return enabled && !moving && hostCount > 1 && current !== null;
}

function moveProblemLine(
  problem: { draftId: string | null; message: string } | null,
  shownDraftId: string | null,
  showsSelector: boolean,
): ReactNode {
  if (!showsSelector || problem?.draftId !== shownDraftId) return null;
  return <ComputerMoveProblemLine message={problem.message} />;
}

export function useChatComputerMove(input: {
  data: DotsData;
  dot: Dot;
  /** The draft id of the shown chat, or null for the start composer. */
  shownDraftId: string | null;
  /** The shown chat once its computer has created it. */
  linkedChat: DotChat | null;
  enabled: boolean;
  /** Shows a saved chat again. */
  showChat(chat: DotChat): void;
}): {
  /** The conversation to show: none while a continuation is being written in its place. */
  conversationOf<T>(selection: T): T | null;
  /** How to mount the start composer: its key changes with the computer it is for. */
  composer: { key: string; move: ChatComputerMove | undefined; ready: boolean };
  notice: ReactNode;
  problem: ReactNode;
  selector: ReactNode;
} {
  const { data, dot, shownDraftId, linkedChat, enabled, showChat } = input;
  const { t } = useTranslation();
  const saved = useHosts();
  const hosts = useMemo(
    () => saved.map((host) => ({ serverId: host.serverId, label: hostDisplayName(host) })),
    [saved],
  );
  const [move, setMove] = useState<ChatComputerMove | null>(null);
  const [problem, setProblem] = useState<{ draftId: string | null; message: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const nameOf = useCallback(
    (serverId: string | null) =>
      hosts.find((host) => host.serverId === serverId)?.label ?? t("that computer"),
    [hosts, t],
  );

  // Leaving the chat before sending abandons the continuation. Once sent, its row owns it.
  useEffect(() => {
    if (!move || shownDraftId === move.continues) return;
    if (shownDraftId !== move.draftId) discard(move.draftId);
    setMove(null);
  }, [move, shownDraftId]);

  const select = useCallback(
    (to: string) => {
      setProblem(null);
      if (shownDraftId === null) {
        repository.change((current) => startElsewhere(current, dot.id, to));
        return;
      }
      if (!linkedChat?.serverId || !linkedChat.agentId) return;
      const from = { serverId: linkedChat.serverId, agentId: linkedChat.agentId };
      const draftId = generateDraftId();
      const fail = (kind: ComputerMoveProblem) =>
        setProblem({
          draftId: linkedChat.draftId,
          message: t(MOVE_PROBLEM_TEXT[kind], { from: nameOf(from.serverId), to: nameOf(to) }),
        });
      setChecking(true);
      void checkComputerMove(from, to, movePorts(from.serverId, from.agentId, draftId))
        .then((found) => {
          if (found) fail(found);
          else
            setMove({
              continues: linkedChat.draftId,
              draftId,
              serverId: to,
              title: linkedChat.title,
            });
          return undefined;
        })
        .finally(() => setChecking(false));
    },
    [dot.id, linkedChat, nameOf, shownDraftId, t],
  );

  const composing = move && shownDraftId === move.continues ? move : null;
  const pending = data.chats.find(
    (chat) => chat.draftId === shownDraftId && chat.continues && !isBotMove(chat, data.chats),
  );
  const moving = composing ?? pending ?? null;
  const original = moving
    ? (data.chats.find((chat) => chat.draftId === moving.continues) ?? null)
    : null;
  const stay = useCallback(() => {
    if (!moving) return;
    discard(moving.draftId);
    setMove(null);
    if (original) showChat(original);
  }, [moving, original, showChat]);

  const notice = moving ? (
    <ComputerMoveNotice
      from={nameOf(original?.serverId ?? null)}
      to={nameOf(moving.serverId)}
      onStay={stay}
    />
  ) : null;
  const current = selectorServerId(data, dot, shownDraftId, linkedChat);
  const showsSelector = showsComputerSelector(enabled, moving, hosts.length, current);
  const problemLine = moveProblemLine(problem, shownDraftId, showsSelector);
  const selector =
    showsSelector && current !== null ? (
      <ChatComputerSelector
        hosts={hosts}
        serverId={current}
        disabled={checking}
        onSelect={select}
      />
    ) : null;

  return {
    conversationOf: (selection) => (composing ? null : selection),
    composer: composing
      ? { key: composing.draftId, move: composing, ready: true }
      : { key: `${dot.id}:${data.runsOn?.[dot.id]?.at ?? 0}`, move: undefined, ready: false },
    notice,
    problem: problemLine,
    selector,
  };
}
