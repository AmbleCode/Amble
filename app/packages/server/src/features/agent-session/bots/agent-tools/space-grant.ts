import type { BotDocument } from "@getpaseo/protocol/bots";
import type { OwnerApprovalApplier } from "../owner-approvals/index.js";
import {
  applyChordsBotAssignment,
  ChordsBotAssignmentError,
  type ChordsBotAssignmentInput,
  type BotAssignmentStore,
} from "./management.js";
import type { PageBindingSync } from "./page-binding-sync.js";

/** Fixed when the change is prepared; the owner approves exactly this and nothing else. */
export interface SpaceGrantPayload {
  dotId: string;
  /** New default Space; it is authorized with it. */
  spaceId?: string;
  authorizeSpaceIds: string[];
  /** Raised by a client's save in Bot settings, not prepared by an agent. */
  fromSettings?: true;
  /** From settings only: the Space was also chosen as the default. */
  makeDefault?: boolean;
}

/** The Space on a computer that a document Space stands for. */
export const spaceHostTarget = (space: BotDocument["spaces"][number]) =>
  space.hostBinding?.spaceId ?? space.id;

const targetOf = (document: BotDocument, spaceId: string) => {
  const space = document.spaces.find((row) => row.id === spaceId);
  if (!space) throw new ChordsBotAssignmentError("CHORDS_BOT_SPACE_NOT_FOUND");
  return spaceHostTarget(space);
};

const requestedSpaces = (payload: SpaceGrantPayload) => [
  ...new Set([...(payload.spaceId ? [payload.spaceId] : []), ...payload.authorizeSpaceIds]),
];

export function settingsSpaceGrantPayload(
  dotId: string,
  spaceId: string,
  makeDefault: boolean,
): Record<string, unknown> {
  return { dotId, authorizeSpaceIds: [spaceId], fromSettings: true, makeDefault };
}

/**
 * Each Space asked for in settings is its own request, so approving or removing one does not
 * expire another. It is stale once the Bot or the Space is gone, or the Space points elsewhere.
 */
export function settingsSpaceGrantStamp(
  document: BotDocument,
  dotId: string,
  spaceId: string,
): string {
  if (!document.bots.some((row) => row.id === dotId))
    throw new ChordsBotAssignmentError("CHORDS_BOT_NOT_SYNCED");
  return `space-grant-settings:${JSON.stringify([dotId, spaceId, targetOf(document, spaceId)])}`;
}

const STAMP = "space-grant:";

/**
 * What the bot may use now, and where the requested Spaces point. A change to either after
 * preparing makes the approval stale.
 */
export function spaceGrantStamp(
  document: BotDocument,
  dotId: string,
  requested: readonly string[] = [],
): string {
  const bot = document.bots.find((row) => row.id === dotId);
  if (!bot) throw new ChordsBotAssignmentError("CHORDS_BOT_NOT_SYNCED");
  const authorized = [...(bot.authorizedSpaceIds ?? (bot.spaceId ? [bot.spaceId] : []))].sort();
  const targets = [...requested].sort().map((id) => [id, targetOf(document, id)]);
  return `${STAMP}${JSON.stringify({ spaceId: bot.spaceId, authorized, targets })}`;
}

export function readSpaceGrantPayload(
  raw: Readonly<Record<string, unknown>> | null,
): SpaceGrantPayload {
  const value = raw as Partial<SpaceGrantPayload> | null;
  if (
    !value ||
    typeof value.dotId !== "string" ||
    !Array.isArray(value.authorizeSpaceIds) ||
    !value.authorizeSpaceIds.every((id) => typeof id === "string") ||
    (value.spaceId !== undefined && typeof value.spaceId !== "string")
  ) {
    throw new Error("OWNER_APPROVAL_STALE");
  }
  return value as SpaceGrantPayload;
}

/** Applier for an approved Space grant (ADR-0108). */
export function createGrantSpaceApplier(
  store: BotAssignmentStore,
  syncPages?: PageBindingSync,
): OwnerApprovalApplier {
  return {
    currentStamp: async (record) => {
      const payload = readSpaceGrantPayload(record.payload);
      const { document } = await store.read();
      return payload.fromSettings
        ? settingsSpaceGrantStamp(document, payload.dotId, payload.authorizeSpaceIds[0] ?? "")
        : spaceGrantStamp(document, payload.dotId, requestedSpaces(payload));
    },
    // A client that was answered with its own document drops the Space on its next read.
    declined: async (record) => {
      if (!readSpaceGrantPayload(record.payload).fromSettings) return;
      const state = await store.read();
      await store.write(state.generation, state.document);
    },
    apply: async (record) => {
      const payload = readSpaceGrantPayload(record.payload);
      if (!record.targetBotId) throw new Error("OWNER_APPROVAL_STALE");
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const state = await store.read();
        if (payload.fromSettings) {
          // Settings access links no Space; the host's follow-up gives the Bot's conversations it.
          const bot = state.document.bots.find((row) => row.id === payload.dotId);
          const next = applyChordsBotAssignment(state.document, payload.dotId, {
            agentId: payload.dotId,
            authorizeSpaceIds: payload.authorizeSpaceIds,
            ...(payload.makeDefault && bot?.spaceId === null
              ? { spaceId: payload.authorizeSpaceIds[0] }
              : {}),
          });
          if ((await store.write(state.generation, next)).type === "saved") return;
          continue;
        }
        const assigned = applyChordsBotAssignment(state.document, payload.dotId, {
          agentId: record.targetBotId,
          authorizeSpaceIds: payload.authorizeSpaceIds,
          ...(payload.spaceId === undefined ? {} : { spaceId: payload.spaceId }),
        });
        const granted = [
          ...payload.authorizeSpaceIds,
          ...(payload.spaceId === undefined ? [] : [payload.spaceId]),
        ];
        // Pages exist only for a Space some computer holds, so approval links an unheld one here.
        const next = syncPages ? await syncPages.link(assigned, granted) : assigned;
        const result = await store.write(state.generation, next);
        if (result.type === "saved") {
          // The page tools read the conversation's Pages binding, not this document.
          await syncPages?.grant({
            agentId: record.targetBotId,
            dotId: payload.dotId,
            document: result.document,
            spaceIds: granted,
            ...(payload.spaceId === undefined ? {} : { defaultSpaceId: payload.spaceId }),
          });
          return;
        }
      }
      throw new ChordsBotAssignmentError("CHORDS_BOT_ASSIGNMENT_CONFLICT");
    },
  };
}

/**
 * Split a request into the part that narrows what a bot may use (applied at once) and the part
 * that widens it (prepared for the owner). Adding a bot to a project is narrowing here: a
 * project grants nothing by itself.
 */
export function splitChordsAssignment(input: ChordsBotAssignmentInput) {
  const spaceId = input.spaceId ? input.spaceId : undefined;
  const authorizeSpaceIds = [...(input.authorizeSpaceIds ?? [])];
  const narrow: ChordsBotAssignmentInput = {
    agentId: input.agentId,
    ...(input.addProjectIds?.length ? { addProjectIds: input.addProjectIds } : {}),
    ...(input.removeProjectIds?.length ? { removeProjectIds: input.removeProjectIds } : {}),
    ...(input.revokeSpaceIds?.length ? { revokeSpaceIds: input.revokeSpaceIds } : {}),
    ...(input.spaceId === null ? { spaceId: null } : {}),
  };
  return {
    widening: spaceId !== undefined || authorizeSpaceIds.length > 0,
    spaceId,
    authorizeSpaceIds,
    narrow,
    narrows: Object.keys(narrow).length > 1,
  };
}
