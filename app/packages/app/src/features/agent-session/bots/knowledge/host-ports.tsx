// The ports Amble's Memories and research panel needs from the app, in one place so every layout
// that mounts the panel (the current one and the new one) builds them the same way: the host's
// knowledge and research requests, the exact-target staging of context into an unsent message, the
// reviewed learning drafts, and the Connections settings for a search service. Nothing here decides
// access; the computer still does.
import { router } from "expo-router";
import { randomUUID } from "expo-crypto";
import { useCallback, useMemo, type ComponentProps } from "react";
import { getHostRuntimeStore, isHostRuntimeConnected, useHosts } from "@/runtime/host-runtime";
import { buildNewWorkspaceDraftKey, generateDraftId } from "@/stores/draft-keys";
import { flushDraftPersistStorage, useDraftStore } from "@/stores/draft-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import { buildNewWorkspaceRoute, buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { hasBotsComposerTarget, type BotsComposerTarget } from "../conversation";
import { prepareBotsCreationDraft } from "../creation-receipts";
import { dotsRepository } from "../device-store";
import { saveBotsDraftPolicy } from "../draft-policy";
import {
  requestBotsKnowledge,
  requestBotsResearch,
  requestBotsTeachDraft,
  supportsBotsKnowledge,
  supportsBotsMemoryCuration,
  supportsBotsResearch,
  supportsBotsTeachDrafts,
} from "../host-capabilities";
import type { useBotsKnowledgeReviews } from "../knowledge-reviews";
import { prepareBotsLearningDraft } from "../learning-draft";
import { useBotsLearningSetup } from "../learning-setup";
import { effectiveBotsPolicy, type DotChat, type DotsData } from "../model";
import { BotsResearchSetup } from "../research-setup";
import type { BotsKnowledgeTarget } from "./index";
import { BotsSkillsList } from "./skills-list";
import type { BotsKnowledgePanel } from "./panel";

export interface KnowledgeHostInput {
  data: DotsData;
  /** Leaves the place that shows the panel. */
  close(): void;
  /** Whether that place is the one on screen now. */
  current(): boolean;
  /** Whether that same place is still open (it may have been closed and another opened). */
  isOpen(): boolean;
  /** Adds text to the exact unsent message of a chat; never sends. */
  addContext(target: BotsComposerTarget, text: string, marker?: string): Promise<unknown>;
  /** Writes the device's Bots store before anything that depends on it. */
  saveBots(): Promise<void>;
  /** Tells the person what happened. */
  say(message: string): void;
  knowledgeReviews: ReturnType<typeof useBotsKnowledgeReviews>;
  /** Shows the Bot's empty start composer. Sends nothing. */
  startNewConversation(dotId: string): void;
  /** Opens the chat where a suggestion waits. */
  openChat?(chat: DotChat): void;
}

/** The knowledge panel's ports, and the sheet the reviewed learning flow draws. */
export function useKnowledgeHost({
  data,
  close,
  current: isCurrentPanel,
  isOpen,
  addContext,
  saveBots,
  say,
  knowledgeReviews,
  startNewConversation,
  openChat,
}: KnowledgeHostInput) {
  const hosts = useHosts();
  const computerName = useCallback(
    (serverId: string) => hosts.find((host) => host.serverId === serverId)?.label || undefined,
    [hosts],
  );
  const prepareLearning = useCallback(
    async (target: BotsKnowledgeTarget, task: string) => {
      await prepareBotsLearningDraft(
        { data: dotsRepository.getSnapshot().data, target, task },
        {
          saveBot: saveBots,
          createId: generateDraftId,
          prepareCreation: prepareBotsCreationDraft,
          savePolicy: saveBotsDraftPolicy,
          isCurrent: () =>
            isCurrentPanel() && hasBotsComposerTarget(dotsRepository.getSnapshot().data, target),
          saveDraft: async ({ draftId, text }) => {
            useDraftStore.getState().saveDraftInput({
              draftKey: buildNewWorkspaceDraftKey(draftId),
              draft: { text, attachments: [] },
            });
            await flushDraftPersistStorage();
          },
          recordDraft: async (draftId, record) => {
            if (
              !dotsRepository.change((current) => ({
                ...current,
                chats: [
                  ...current.chats,
                  {
                    draftId,
                    dotId: record.dotId,
                    pageId: null,
                    title: "Learning",
                    createdAt: Date.now(),
                    serverId: null,
                    workspaceId: null,
                    agentId: null,
                    policy: { ...record.policy, connectedApps: false },
                  },
                ],
              }))
            )
              throw new Error("DOTS_SAVE_REQUIRED");
            await saveBots();
          },
          openDraft: (draftId, serverId) => {
            close();
            router.push(buildNewWorkspaceRoute({ draftId, serverId }));
          },
        },
      );
    },
    [saveBots, close, isCurrentPanel],
  );
  const learningOptions = useMemo(
    () => ({
      getData: () => dotsRepository.getSnapshot().data,
      current: isCurrentPanel,
      client: (serverId: string) => getHostRuntimeStore().getClient(serverId),
      online: (serverId: string) =>
        isHostRuntimeConnected(getHostRuntimeStore().getSnapshot(serverId)),
      prepareAgent: prepareLearning,
    }),
    [isCurrentPanel, prepareLearning],
  );
  const learning = useBotsLearningSetup(learningOptions);
  const researchPorts = useMemo(
    () => ({
      supports: supportsBotsResearch,
      request: requestBotsResearch,
      createId: randomUUID,
      manageSearchService: (target: { serverId: string }) => {
        close();
        router.push(buildSettingsHostSectionRoute(target.serverId, "mcp"));
      },
    }),
    [close],
  );
  const knowledgePorts = useMemo<ComponentProps<typeof BotsKnowledgePanel>["ports"]>(
    () => ({
      computerName,
      request: requestBotsKnowledge,
      supports: supportsBotsKnowledge,
      curates: supportsBotsMemoryCuration,
      createId: generateDraftId,
      confirm: confirmDialog,
      addContext: async (target, text) => {
        await addContext(target, text);
      },
      prepareResearch: async (target, _dot, task) => {
        await addContext(target, task);
      },
      teachLessons: {
        supported: supportsBotsTeachDrafts,
        list: async (target) => {
          const result = await requestBotsTeachDraft(target.serverId, {
            action: "teach_list",
            botId: target.agentId,
          });
          return result.teachDrafts ?? [];
        },
        get: async (target, draftId) => {
          const result = await requestBotsTeachDraft(target.serverId, {
            action: "teach_get",
            botId: target.agentId,
            draftId,
          });
          if (!result.teachDraft) throw new Error("BOT_TEACH_DRAFT_NOT_FOUND");
          return result.teachDraft;
        },
        delete: async (target, draftId) => {
          await requestBotsTeachDraft(target.serverId, {
            action: "teach_delete",
            botId: target.agentId,
            draftId,
          });
        },
      },
      startLearningConversation: async (_target, botDot) => {
        // Enrollment is fixed when a conversation first binds, so the only way to learn is a new,
        // empty conversation. It inherits the Bot's own policy; this never changes that policy.
        const bot = data.dots.find((entry) => entry.id === botDot.id) ?? botDot;
        if (!effectiveBotsPolicy(data, bot).learning) return "policy-off";
        close();
        startNewConversation(bot.id);
        return "started";
      },
      openChat: openChat
        ? (chat) => {
            close();
            openChat(chat);
          }
        : undefined,
      reviewProjectMemory: knowledgeReviews.reviewProjectMemory,
      prepareNewSkill: knowledgeReviews.prepareNewSkill,
      learning: learning.ports,
      renderSkills: (props) => <BotsSkillsList {...props} />,
      renderResearch: (target, active, onCaptured) => (
        <BotsResearchSetup
          target={target}
          active={active}
          ports={researchPorts}
          onCaptured={onCaptured}
        />
      ),
      onPolicySaved: (target) => {
        if (isOpen() && hasBotsComposerTarget(dotsRepository.getSnapshot().data, target))
          say(
            "Reviewed permissions saved for this exact conversation. Future chat defaults are unchanged.",
          );
      },
    }),
    [
      computerName,
      addContext,
      knowledgeReviews.reviewProjectMemory,
      knowledgeReviews.prepareNewSkill,
      openChat,
      data,
      close,
      startNewConversation,
      learning.ports,
      researchPorts,
      isOpen,
      say,
    ],
  );
  return { ports: knowledgePorts, learningSheet: learning.sheet };
}
