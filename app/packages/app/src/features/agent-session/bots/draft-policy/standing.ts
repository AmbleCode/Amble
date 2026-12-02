import type { DotsData } from "../model";
import { makeBotsDraftPolicy, type BotsDraftPolicy } from "./model";
import { createBotsDraftPolicyRepository, type BotsDraftPolicyStorage } from "./repository";
import { createBotsSendReviews } from "./review-repository";

/** The part of the Bots data, shared between a person's devices, that names Bot drafts. */
export type BotsDraftData = Pick<DotsData, "dots" | "chats" | "spaces" | "policy">;

/**
 * - `ordinary`: not a Bot draft, or the person chose to continue without Bot tools.
 * - `ready`: this device holds the request the draft is sent with.
 * - `missing`: a Bot draft whose request this device does not hold.
 * - `changed`: an unsent composer draft whose Bot settings no longer match its request.
 * - `unlinked`: as `changed`, and the settings now need a Space linked to a computer.
 */
export type BotsDraftStanding =
  | { standing: "ordinary" | "ready" | "missing" | "unlinked" }
  | { standing: "changed"; next: BotsDraftPolicy };

/** A Bot's composer draft, or a saved Bot chat, whichever device prepared it. */
function isBotsDraft(data: BotsDraftData, draftId: string): boolean {
  return (
    data.dots.some((dot) => dot.composerDraftId === draftId) ||
    data.chats.some((chat) => chat.draftId === draftId)
  );
}

/** What a request grants. Names and the order of Spaces change nothing it allows. */
function grantsOf(policy: BotsDraftPolicy): string {
  return JSON.stringify([
    policy.dotId,
    policy.spaces
      .map((space) => JSON.stringify([space.localId, space.serverId, space.spaceId]))
      .sort(),
    policy.defaultLocalSpaceId,
    policy.policy.research,
    policy.policy.memory,
    policy.policy.learning,
    policy.policy.skillDelivery,
    policy.managedConnections === true,
  ]);
}

export function judgeBotsDraft(input: {
  data: BotsDraftData;
  draftId: string;
  stored: BotsDraftPolicy | null;
  ordinaryChosen: boolean;
}): BotsDraftStanding {
  const { data, draftId, stored } = input;
  if (!stored)
    return {
      standing: !input.ordinaryChosen && isBotsDraft(data, draftId) ? "missing" : "ordinary",
    };
  // Learning and page-task chats keep the request they were prepared with.
  const dot = data.dots.find((row) => row.composerDraftId === draftId);
  if (!dot) return { standing: "ready" };
  let next: BotsDraftPolicy | null;
  try {
    next = makeBotsDraftPolicy(data as DotsData, dot, draftId);
  } catch (error) {
    if (error instanceof Error && error.message === "SONG_CREATION_HOST_LINK_REQUIRED")
      return { standing: "unlinked" };
    throw error;
  }
  if (!next || grantsOf(next) === grantsOf(stored)) return { standing: "ready" };
  return { standing: "changed", next };
}

/** A send already locked a request for this draft; a retry must repeat exactly that one. */
export async function botsDraftWasSent(
  storage: BotsDraftPolicyStorage,
  draftId: string,
  serverIds: readonly string[],
): Promise<boolean> {
  const reviews = createBotsSendReviews(storage);
  for (const serverId of new Set(serverIds.filter(Boolean)))
    if ((await reviews.load(draftId, serverId))?.locked) return true;
  return false;
}

/**
 * Replaces an unsent draft's request with what the Bot's settings ask now, and forgets every choice
 * made on the old one, so nothing stays ticked. A sent draft is left as it is.
 */
export async function refreshBotsDraftRequest(
  storage: BotsDraftPolicyStorage,
  next: BotsDraftPolicy,
  serverIds: readonly string[],
): Promise<"sent" | "refreshed"> {
  const reviewed = [...new Set(serverIds.filter(Boolean))];
  if (await botsDraftWasSent(storage, next.draftId, reviewed)) return "sent";
  const reviews = createBotsSendReviews(storage);
  for (const serverId of reviewed)
    if (!(await reviews.discardUnsent(next.draftId, serverId))) return "sent";
  await createBotsDraftPolicyRepository(storage).replace(next);
  return "refreshed";
}

const REFUSALS = {
  missing:
    "This Bot chat has no Bot settings on this device. Open it on the device that prepared it, or start a new chat from the Bot. SONG_CREATION_REQUEST_MISSING",
  changed: "This Bot's settings changed. Review them before sending. SONG_CREATION_REVIEW_CHANGED",
  unlinked:
    "This Bot's settings now need a linked Space. Link one or turn off optional capabilities in specialist settings. SONG_CREATION_HOST_LINK_REQUIRED",
} as const;

/**
 * The check every send makes against the latest saved state: returns the draft's request, null for an
 * ordinary chat, and refuses a Bot draft that must not be sent as it stands.
 */
export async function assertBotsDraftSendable(
  storage: BotsDraftPolicyStorage,
  input: {
    draftId: string;
    serverIds: readonly string[];
    readData(): Promise<BotsDraftData>;
  },
): Promise<BotsDraftPolicy | null> {
  const policies = createBotsDraftPolicyRepository(storage);
  const stored = await policies.load(input.draftId);
  const ordinaryChosen = await policies.choseOrdinary(input.draftId);
  const { standing } = judgeBotsDraft({
    data: await input.readData(),
    draftId: input.draftId,
    stored,
    ordinaryChosen,
  });
  if (standing === "ordinary" || standing === "ready") return stored;
  if (standing !== "missing") {
    const serverIds = [
      ...input.serverIds,
      ...(stored?.spaces.map((space) => space.serverId) ?? []),
    ];
    if (await botsDraftWasSent(storage, input.draftId, serverIds)) return stored;
  }
  throw new Error(REFUSALS[standing]);
}
