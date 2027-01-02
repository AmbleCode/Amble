// Ties "Move chat to another Bot" to a Bot's chat: the sheet on the old Bot, the unsent move on the
// new one, and archiving the old chat once the new one exists (see ./model.ts).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { create } from "zustand";
import {
  buildDraftWorkspaceAttachmentScopeKey,
  useWorkspaceAttachmentsStore,
} from "@/attachments/workspace-attachments-store";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { useHostMayHaveFeature } from "@/features/host-presence/update-notices";
import type { ForkMoveAction } from "@/hooks/fork-chat-destination";
import { generateDraftId } from "@/stores/draft-keys";
import { useSessionStore } from "@/stores/session-store";
import { cancelComputerMove } from "../computer-move/model";
import { resolveDotComputerServerId } from "../computer/resolve-computer";
import { dotsRepository as repository } from "../device-store";
import type { Dot, DotChat, DotsData } from "../model";
import { coordinatedProject } from "../project-board/model";
import {
  botMoveTargets,
  checkBotMove,
  createdBotMoves,
  finishBotMove,
  type BotChatMove,
  type BotMovePorts,
} from "./model";
import { ComputerMoveProblemLine } from "../computer-move/view";
import { BotMoveNotice, BotMoveSheet } from "./view";

/** Unsent moves, by the Bot they are going to. They do not outlive the app. */
const useBotMoves = create<{ byTarget: Readonly<Record<string, BotChatMove>> }>(() => ({
  byTarget: {},
}));

function setPending(toDotId: string, move: BotChatMove | null) {
  useBotMoves.setState(({ byTarget }) => {
    const next = { ...byTarget };
    if (move) next[toDotId] = move;
    else delete next[toDotId];
    return { byTarget: next };
  });
}

function movePorts(serverId: string, agentId: string, draftId: string): BotMovePorts {
  return {
    online: (id) => isHostRuntimeConnected(getHostRuntimeStore().getSnapshot(id)),
    busy: () => {
      const agent = useSessionStore.getState().sessions[serverId]?.agents.get(agentId);
      return agent?.status === "running" || Boolean(agent?.pendingPermissions?.length);
    },
    readHistory: async () => {
      const client = getHostRuntimeStore().getClient(serverId);
      if (!client) throw new Error("HOST_UNAVAILABLE");
      const payload = await client.buildAgentForkContext(agentId);
      if (!payload.attachment) throw new Error("FORK_CONTEXT_MISSING");
      useWorkspaceAttachmentsStore.getState().setWorkspaceAttachments({
        scopeKey: buildDraftWorkspaceAttachmentScopeKey(draftId),
        attachments: [
          {
            kind: "chat_history",
            id: `chat_history:${draftId}`,
            attachment: payload.attachment,
            source: {
              serverId,
              agentId,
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

function discard(move: BotChatMove) {
  setPending(move.toDotId, null);
  repository.change((current) => cancelComputerMove(current, move.draftId));
  useWorkspaceAttachmentsStore.getState().setWorkspaceAttachments({
    scopeKey: buildDraftWorkspaceAttachmentScopeKey(move.draftId),
    attachments: [],
  });
}

/** Archives the chat a finished move came from. Left for next time while its computer is away. */
async function archiveMoved(draftId: string): Promise<void> {
  const { chats } = repository.getSnapshot().data;
  const row = chats.find((chat) => chat.draftId === draftId);
  const old = chats.find((chat) => chat.draftId === row?.continues);
  if (old?.serverId && old.agentId) {
    const runtime = getHostRuntimeStore();
    if (!isHostRuntimeConnected(runtime.getSnapshot(old.serverId))) return;
    const client = runtime.getClient(old.serverId);
    if (!client) return;
    await client.archiveAgent(old.agentId);
  }
  repository.change((current) => finishBotMove(current, draftId, Date.now()));
}

function botName(data: DotsData, dotId: string): string {
  return data.dots.find((dot) => dot.id === dotId)?.name.trim() ?? "";
}

export function useBotChatMove(input: {
  data: DotsData;
  dot: Dot;
  /** The draft id of the shown chat, or null for the start composer. */
  shownDraftId: string | null;
  /** The shown chat once its computer has created it. */
  linkedChat: DotChat | null;
  /** Shows the other Bot's empty chat. */
  openBot(dotId: string): void;
  /** Shows a saved chat of another Bot again. */
  openChat(chat: DotChat): void;
}): {
  /** Offered in the chat's Fork menu; null where this chat cannot move. */
  action: ForkMoveAction | null;
  /** The move being written here, if any, for the start composer. */
  move: BotChatMove | undefined;
  notice: ReactNode;
  sheet: ReactNode;
} {
  const { data, dot, shownDraftId, linkedChat, openBot, openChat } = input;
  const { t } = useTranslation();
  const [choosing, setChoosing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const pending = useBotMoves((state) => state.byTarget[dot.id]);
  const serverId = linkedChat?.serverId ?? "";
  const canFork = useHostMayHaveFeature(serverId, "agentForkContext");
  const offered = Boolean(
    linkedChat?.serverId && linkedChat.agentId && canFork && !coordinatedProject(data, dot.id),
  );

  // Once sent, the new row owns the move. Opening another chat here first abandons it. The chat
  // this Bot was showing is still on screen for a moment after the pick, so it only counts once
  // the move itself has been shown.
  const shownMove = useRef<string | null>(null);
  useEffect(() => {
    if (!pending) return;
    if (data.chats.some((chat) => chat.draftId === pending.draftId && chat.agentId))
      setPending(dot.id, null);
    else if (shownDraftId === null || shownDraftId === pending.draftId)
      shownMove.current = pending.draftId;
    else if (shownMove.current === pending.draftId) discard(pending);
  }, [data.chats, dot.id, pending, shownDraftId]);

  const createdDraftId = createdBotMoves(data, dot.id)[0]?.draftId;
  useEffect(() => {
    // A failed archive keeps both chats; it is tried again the next time this Bot's chat opens.
    if (createdDraftId) void archiveMoved(createdDraftId).catch(() => undefined);
  }, [createdDraftId]);

  const open = useCallback(() => {
    setProblem(null);
    setChoosing(true);
  }, []);
  const close = useCallback(() => setChoosing(false), []);
  const select = useCallback(
    (target: Dot) => {
      setChoosing(false);
      if (!linkedChat?.serverId || !linkedChat.agentId) return;
      const source = linkedChat.serverId;
      const draftId = generateDraftId();
      const move: BotChatMove = {
        continues: linkedChat.draftId,
        draftId,
        fromDotId: dot.id,
        toDotId: target.id,
        serverId: resolveDotComputerServerId(target, data.chats, data.runsOn) || source,
        title: linkedChat.title,
      };
      void checkBotMove(source, movePorts(source, linkedChat.agentId, draftId)).then((found) => {
        if (found) setProblem(t(`botsMoveChat.${found}`));
        else {
          setPending(target.id, move);
          openBot(target.id);
        }
        return undefined;
      });
    },
    [data.chats, data.runsOn, dot.id, linkedChat, openBot, t],
  );

  const action = useMemo(
    () => (offered ? { label: t("botsMoveChat.action"), onMove: open } : null),
    [offered, open, t],
  );
  const stay = useCallback(() => {
    if (!pending) return;
    discard(pending);
    const old = data.chats.find((chat) => chat.draftId === pending.continues);
    if (old) openChat(old);
  }, [data.chats, openChat, pending]);

  const composing = pending && shownDraftId === null ? pending : undefined;
  const sending = data.chats.find((chat) => chat.draftId === shownDraftId && chat.continues);
  const moving = composing ?? (sending?.draftId === pending?.draftId ? pending : undefined);
  let notice: ReactNode = null;
  if (moving)
    notice = (
      <BotMoveNotice
        from={botName(data, moving.fromDotId)}
        to={botName(data, moving.toDotId)}
        onStay={stay}
      />
    );
  else if (problem) notice = <ComputerMoveProblemLine message={problem} />;
  return {
    action,
    move: composing,
    notice,
    sheet: choosing ? (
      <BotMoveSheet
        from={botName(data, dot.id)}
        bots={botMoveTargets(data, dot.id)}
        onSelect={select}
        onClose={close}
      />
    ) : null,
  };
}
