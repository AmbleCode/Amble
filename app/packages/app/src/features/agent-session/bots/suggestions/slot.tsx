// Supplies the suggestion card to a Bot's conversation. Draws nothing for a draft chat, a host
// without Bots knowledge, a person who is not the computer's owner, or when nothing is waiting:
// the card never adds a warning of its own.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import { dotsRepository } from "../device-store";
import { requestBotsKnowledge } from "../host-capabilities";
import { BotsSuggestionCard } from "./card";
import { createSuggestionsModel, type BotSuggestion } from "./model";
import { useBotsKnowledgeReviews } from "../knowledge-reviews";
import type { BotsKnowledgeTarget } from "../knowledge";
import { BotsSkillPlacing, type BotsSkillPlacingProps } from "./placing";
import { createSuggestionsPorts } from "./wire";

export interface BotsSuggestionSlotProps {
  serverId: string;
  agentId: string;
  dotId: string;
  botName: string;
  compact: boolean;
  workspaceId: string;
  draftId: string;
}

export function BotsSuggestionSlot(props: BotsSuggestionSlotProps) {
  const { serverId } = props;
  const knowledge = useHostFeature(serverId, "botKnowledge");
  const connected = useHostRuntimeIsConnected(serverId);
  const owner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  if (!knowledge || !connected || !owner) return null;
  return <SlotBody key={`${serverId}:${props.agentId}:${props.dotId}`} {...props} />;
}

function chatTitle(agentId: string) {
  return dotsRepository.getSnapshot().data.chats.find((chat) => chat.agentId === agentId)?.title;
}

function SlotBody({
  serverId,
  agentId,
  dotId,
  botName,
  compact,
  workspaceId,
  draftId,
}: BotsSuggestionSlotProps) {
  const alive = useRef(true);
  const [model] = useState(() =>
    createSuggestionsModel(
      { agentId, dotId },
      createSuggestionsPorts(serverId, agentId),
      () => alive.current,
    ),
  );
  useEffect(() => {
    alive.current = true;
    model.setActive(true);
    return () => {
      alive.current = false;
      model.setActive(false);
    };
  }, [model]);
  const active = useRetainedPanelActive();
  const status = useSessionStore((state) => state.sessions[serverId]?.agents?.get(agentId)?.status);
  const supportsEdit = useHostFeature(serverId, "botSuggestions");
  // Mount, focus and turn settle. A running turn may still be proposing, so it waits.
  useEffect(() => {
    if (active && status !== "running") void model.refresh();
  }, [model, active, status]);
  const renderPlacing = useMemo(
    () =>
      function placingFor(item: BotSuggestion) {
        return (
          <PlacingWithReviews
            item={item}
            agentId={agentId}
            size={compact ? "md" : "sm"}
            request={(request) => requestBotsKnowledge(serverId, request)}
            confirm={confirmDialog}
            onApplied={() => void model.refresh()}
            target={{ serverId, workspaceId, agentId, draftId, dotId }}
          />
        );
      },
    [agentId, compact, serverId, workspaceId, draftId, dotId, model],
  );
  return (
    <BotsSuggestionCard
      model={model}
      botName={botName}
      chatTitle={chatTitle}
      canEdit={supportsEdit}
      compact={compact}
      renderPlacing={renderPlacing}
    />
  );
}

const noContext = async () => {
  throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
};

/** The reviewed new-project-skill sheet lives with the step that opens it, so it costs nothing until needed. */
function PlacingWithReviews({
  target,
  ...props
}: Omit<BotsSkillPlacingProps, "prepareNewSkill"> & { target: BotsKnowledgeTarget }) {
  const reviews = useBotsKnowledgeReviews({ addContext: noContext });
  const prepareNewSkill = useCallback(
    (proposal: Parameters<typeof reviews.prepareNewSkill>[1]) =>
      reviews.prepareNewSkill(target, proposal),
    [reviews, target],
  );
  return (
    <>
      <BotsSkillPlacing {...props} prepareNewSkill={prepareNewSkill} />
      {reviews.sheets}
    </>
  );
}
