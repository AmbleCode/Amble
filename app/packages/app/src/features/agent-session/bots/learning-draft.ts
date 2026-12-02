import { prepareDotChat, type DotChatDraft } from "./handoff";
import { hasBotsComposerTarget } from "./conversation";
import { authorizedSpaceIdsOf, type DotsData } from "./model";
import type { BotsDraftPolicy } from "./draft-policy";
import type { BotsKnowledgeTarget } from "./knowledge";

export interface BotsLearningDraftPorts {
  saveSong(): Promise<void>;
  createId(): string;
  savePolicy(value: BotsDraftPolicy): Promise<void>;
  prepareCreation(draftId: string, dotId: string): Promise<void>;
  saveDraft(draft: DotChatDraft): Promise<void>;
  recordDraft(
    draftId: string,
    context: { dotId: string; serverId: string; policy: BotsDraftPolicy["policy"] },
  ): Promise<void>;
  openDraft(draftId: string, serverId: string): void;
  isCurrent(): boolean;
}

/** Separate unsent canonical learner; existing task/model defaults, provider permissions and Send review retain their owners. */
export async function prepareBotsLearningDraft(
  input: {
    data: DotsData;
    target: BotsKnowledgeTarget;
    task: string;
  },
  ports: BotsLearningDraftPorts,
) {
  const { data, target, task } = input;
  const dot = data.dots.find((row) => row.id === target.dotId);
  if (!dot || !hasBotsComposerTarget(data, target)) throw new Error("SONG_LEARNING_TARGET_CHANGED");
  if (data.chats.length >= 512) throw new Error("DOTS_CHAT_LIMIT");
  const authorized = new Set(authorizedSpaceIdsOf(dot));
  const spaces = data.spaces
    .filter((space) => authorized.has(space.id) && space.hostBinding?.serverId === target.serverId)
    .map((space) => ({
      localId: space.id,
      serverId: target.serverId,
      spaceId: space.hostBinding!.spaceId ?? space.id,
      name: space.name,
    }));
  if (!spaces.length) throw new Error("SONG_CREATION_HOST_LINK_REQUIRED");
  const defaultLocalSpaceId = spaces.some((space) => space.localId === dot.spaceId)
    ? dot.spaceId
    : null;
  const policy = { learning: true, memory: false, research: false, skillDelivery: false };
  const independent = { ...dot, modelBinding: null, profileBinding: null };
  const check = () => {
    if (!ports.isCurrent()) throw new Error("SONG_LEARNING_TARGET_CHANGED");
  };
  const step = async (operation: () => Promise<void>) => {
    check();
    await operation();
    check();
  };
  check();
  return prepareDotChat(
    { dot: independent, task },
    {
      createId: ports.createId,
      saveSong: () => step(ports.saveSong),
      preparePolicy: async (draftId) => {
        await step(() => ports.prepareCreation(draftId, dot.id));
        const snapshot: BotsDraftPolicy = {
          version: 1,
          draftId,
          dotId: dot.id,
          dotName: dot.name,
          spaces,
          defaultLocalSpaceId,
          policy,
          managedConnections: false,
        };
        await step(() => ports.savePolicy(snapshot));
      },
      saveDraft: (draft) => step(() => ports.saveDraft(draft)),
      recordDraft: (draftId) =>
        step(() =>
          ports.recordDraft(draftId, { dotId: dot.id, serverId: target.serverId, policy }),
        ),
      openDraft: (draftId) => {
        check();
        ports.openDraft(draftId, target.serverId);
      },
    },
  );
}
