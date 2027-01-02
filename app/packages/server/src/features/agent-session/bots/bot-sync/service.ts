import { z } from "zod";
import {
  BotDocumentSchema,
  BotsRequestSchema,
  BotsResultSchema,
  type BotResetCounts,
  type BotsResult,
} from "@getpaseo/protocol/bots";
import {
  ChordsBotAssignmentError,
  removeChordsBotFromDocument,
} from "../agent-tools/management.js";

export const BOTS_MAX_BYTES = 4 * 1024 * 1024;
/** This service owns the document pair only; the global look has its own service and action. */
export type BotsDocumentResult = Extract<
  BotsResult,
  { type: "document" | "conflict" | "removed" | "reset_plan" | "reset" }
>;
/** Moves what this computer holds between the owner and one Bot aside. The Bot row stays. */
export interface BotsResetPort {
  plan(botId: string, document: BotsState["document"]): Promise<BotResetCounts>;
  apply(
    botId: string,
    document: BotsState["document"],
    assertCurrent: () => void,
  ): Promise<{ counts: BotResetCounts; savedTo: string; removedChats: string[] }>;
  /** The caller is only told that the reset failed; the host records why. */
  failed?(botId: string, error: unknown): void;
}
/** Real removal hook: delete the removed Bot's schedules before the document change is saved. */
export interface BotsScheduleRemovalPort {
  deleteForDot(dotId: string): Promise<{ deleted: number }>;
}
export const BotsStateSchema = z.strictObject({
  generation: z.number().int().safe().nonnegative(),
  document: BotDocumentSchema,
});
export type BotsState = z.infer<typeof BotsStateSchema>;
export interface BotsPersistence {
  load(): Promise<unknown | null>;
  save(state: BotsState, assertCurrent: () => void): Promise<void>;
}
export interface BotsAccess {
  actor: string;
  current(): boolean;
}
export class BotsError extends Error {
  readonly code:
    | "BOTS_DENIED"
    | "BOTS_INVALID"
    | "BOTS_LIMIT"
    | "BOTS_UNAVAILABLE"
    | "BOTS_NOT_SYNCED"
    | "BOTS_REMOVAL_FAILED"
    | "BOTS_RESET_FAILED";
  constructor(
    code:
      | "BOTS_DENIED"
      | "BOTS_INVALID"
      | "BOTS_LIMIT"
      | "BOTS_UNAVAILABLE"
      | "BOTS_NOT_SYNCED"
      | "BOTS_REMOVAL_FAILED"
      | "BOTS_RESET_FAILED",
  ) {
    super(code);
    this.code = code;
  }
}

/** One host-owned serial writer. References are metadata, never runtime authorization. */
export class BotsService {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly persistence: BotsPersistence,
    private readonly schedules?: BotsScheduleRemovalPort,
    /**
     * Runs after a save or removal is durable, outside the writer lane. Used to take Space access
     * the new document no longer grants away from the Bot's conversations; it cannot undo the save.
     */
    private readonly onSaved?: (previous: BotsState, next: BotsState) => Promise<void>,
    private readonly reset?: BotsResetPort,
  ) {}

  /**
   * Replaces a Bot chat's provisional first-line title with a generated one. A title that no
   * longer equals the provisional value belongs to the person and is left untouched.
   */
  retitleChatForAgent(
    access: BotsAccess | null,
    input: { agentId: string; previousTitle: string; title: string },
  ): Promise<"updated" | "missing" | "user-set"> {
    const assertCurrent = () => {
      let allowed = false;
      try {
        allowed = !!access && access.actor === "owner" && access.current();
      } catch {
        /* An unreadable live role is denied. */
      }
      if (!allowed) throw new BotsError("BOTS_DENIED");
    };
    try {
      assertCurrent();
    } catch (error) {
      return Promise.reject(error);
    }
    const run = this.tail.then(async (): Promise<"updated" | "missing" | "user-set"> => {
      assertCurrent();
      try {
        const raw = await this.persistence.load();
        assertCurrent();
        const state = BotsStateSchema.safeParse(
          raw ?? {
            generation: 0,
            document: { version: 1, bots: [], spaces: [], projects: [], chats: [] },
          },
        );
        if (!state.success) throw new BotsError("BOTS_UNAVAILABLE");
        const chat = state.data.document.chats.find((row) => row.agentId === input.agentId);
        if (!chat) return "missing";
        const title = input.title.trim().slice(0, 160);
        if (!title) return "user-set";
        if (chat.title !== input.previousTitle) return "user-set";
        if (chat.title === title) return "updated";
        if (state.data.generation === Number.MAX_SAFE_INTEGER) throw new BotsError("BOTS_LIMIT");
        const nextDocument = BotDocumentSchema.safeParse({
          ...state.data.document,
          chats: state.data.document.chats.map((row) =>
            row.draftId === chat.draftId ? { ...row, title } : row,
          ),
        });
        if (!nextDocument.success) throw new BotsError("BOTS_INVALID");
        const updated = { generation: state.data.generation + 1, document: nextDocument.data };
        if (Buffer.byteLength(JSON.stringify(updated)) > BOTS_MAX_BYTES)
          throw new BotsError("BOTS_LIMIT");
        assertCurrent();
        await this.persistence.save(updated, assertCurrent);
        assertCurrent();
        return "updated";
      } catch (error) {
        if (error instanceof BotsError) throw error;
        throw new BotsError("BOTS_UNAVAILABLE");
      }
    });
    this.tail = run.catch(() => {});
    return run;
  }

  private async removeBot(
    current: BotsState,
    request: { expectedGeneration: number; botId: string },
    assertCurrent: () => void,
    onChanged: (change: { previous: BotsState; next: BotsState }) => void,
  ): Promise<BotsDocumentResult> {
    if (request.expectedGeneration !== current.generation)
      return { type: "conflict", generation: current.generation };
    if (current.generation === Number.MAX_SAFE_INTEGER) throw new BotsError("BOTS_LIMIT");
    let document = current.document;
    try {
      // A missing row is not a removal: nothing is deleted, including old schedules.
      document = removeChordsBotFromDocument(current.document, request.botId);
    } catch (error) {
      if (error instanceof ChordsBotAssignmentError && error.code === "CHORDS_BOT_NOT_SYNCED")
        throw new BotsError("BOTS_NOT_SYNCED");
      throw new BotsError("BOTS_INVALID");
    }
    let deletedSchedules = 0;
    try {
      deletedSchedules = (await this.schedules?.deleteForDot(request.botId))?.deleted ?? 0;
    } catch {
      // Keep the Bot row so the removal can be retried; no success is reported.
      throw new BotsError("BOTS_REMOVAL_FAILED");
    }
    assertCurrent();
    const state = { generation: current.generation + 1, document };
    if (Buffer.byteLength(JSON.stringify(state)) > BOTS_MAX_BYTES)
      throw new BotsError("BOTS_LIMIT");
    await this.persistence.save(state, assertCurrent);
    onChanged({ previous: current, next: state });
    assertCurrent();
    return BotsResultSchema.parse({
      type: "removed",
      ...state,
      deletedSchedules,
    }) as BotsDocumentResult;
  }

  private async resetBot(
    current: BotsState,
    request:
      | { action: "reset_plan"; botId: string }
      | { action: "reset"; botId: string; expectedGeneration: number },
    assertCurrent: () => void,
  ): Promise<BotsDocumentResult> {
    if (!this.reset) throw new BotsError("BOTS_UNAVAILABLE");
    if (request.action === "reset" && request.expectedGeneration !== current.generation)
      return { type: "conflict", generation: current.generation };
    if (!current.document.bots.some((bot) => bot.id === request.botId))
      throw new BotsError("BOTS_NOT_SYNCED");
    if (request.action === "reset" && current.generation === Number.MAX_SAFE_INTEGER)
      throw new BotsError("BOTS_LIMIT");
    try {
      if (request.action === "reset_plan") {
        const counts = await this.reset.plan(request.botId, current.document);
        assertCurrent();
        return { type: "reset_plan", botId: request.botId, counts };
      }
      const done = await this.reset.apply(request.botId, current.document, assertCurrent);
      const removed = new Set(done.removedChats);
      const state = {
        generation: current.generation + 1,
        document: {
          ...current.document,
          chats: current.document.chats.filter((chat) => !removed.has(chat.draftId)),
        },
      };
      assertCurrent();
      await this.persistence.save(state, assertCurrent);
      assertCurrent();
      return BotsResultSchema.parse({
        type: "reset",
        ...state,
        counts: done.counts,
        savedTo: done.savedTo,
      }) as BotsDocumentResult;
    } catch (error) {
      // The document keeps its links, so the reset can be run again.
      if (error instanceof BotsError) throw error;
      this.reset.failed?.(request.botId, error);
      throw new BotsError("BOTS_RESET_FAILED");
    }
  }

  execute(
    access: BotsAccess | null,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<BotsDocumentResult> {
    const assertCurrent = () => {
      let allowed = false;
      try {
        allowed = !!access && access.actor === "owner" && !signal?.aborted && access.current();
      } catch {
        /* An unreadable live role is denied. */
      }
      if (!allowed) throw new BotsError("BOTS_DENIED");
    };
    // Authenticate before touching even the shape of a supplied payload.
    try {
      assertCurrent();
    } catch (error) {
      return Promise.reject(error);
    }
    let changed: { previous: BotsState; next: BotsState } | null = null;
    const run = this.tail.then(async (): Promise<BotsDocumentResult> => {
      assertCurrent();
      try {
        let bytes: number;
        try {
          bytes = Buffer.byteLength(JSON.stringify(input));
        } catch {
          throw new BotsError("BOTS_INVALID");
        }
        if (bytes > BOTS_MAX_BYTES) throw new BotsError("BOTS_LIMIT");
        const parsed = BotsRequestSchema.safeParse(input);
        if (!parsed.success) throw new BotsError("BOTS_INVALID");
        const raw = await this.persistence.load();
        assertCurrent();
        const saved = BotsStateSchema.safeParse(
          raw ?? {
            generation: 0,
            document: { version: 1, bots: [], spaces: [], projects: [], chats: [] },
          },
        );
        // Corruption is unavailable; never replace it with an empty authoritative store.
        if (!saved.success) throw new BotsError("BOTS_UNAVAILABLE");
        let state = saved.data;
        const request = parsed.data;
        if (request.action === "save") {
          if (request.expectedGeneration !== state.generation)
            return { type: "conflict", generation: state.generation };
          if (state.generation === Number.MAX_SAFE_INTEGER) throw new BotsError("BOTS_LIMIT");
          const previous = state;
          state = { generation: state.generation + 1, document: request.document };
          if (Buffer.byteLength(JSON.stringify(state)) > BOTS_MAX_BYTES)
            throw new BotsError("BOTS_LIMIT");
          assertCurrent();
          await this.persistence.save(state, assertCurrent);
          changed = { previous, next: state };
          assertCurrent();
        } else if (request.action === "reset_plan" || request.action === "reset") {
          return await this.resetBot(state, request, assertCurrent);
        } else if (request.action === "remove") {
          return await this.removeBot(state, request, assertCurrent, (change) => {
            changed = change;
          });
        }
        // Strict projection prevents extra persisted keys (credentials or runtime state) escaping.
        return BotsResultSchema.parse({
          type: "document",
          ...state,
        }) as BotsDocumentResult;
      } catch (error) {
        if (error instanceof BotsError) throw error;
        throw new BotsError("BOTS_UNAVAILABLE");
      }
    });
    this.tail = run.catch(() => {});
    const after = async () => {
      // A save that reported a later failure is still on disk, so its narrowing still applies.
      const saved = changed as { previous: BotsState; next: BotsState } | null;
      if (!saved || !this.onSaved) return;
      try {
        await this.onSaved(saved.previous, saved.next);
      } catch {
        // The hook reports its own failures; the save result stands.
      }
    };
    return run.then(
      async (result) => {
        await after();
        return result;
      },
      async (error: unknown) => {
        await after();
        throw error;
      },
    );
  }
}
