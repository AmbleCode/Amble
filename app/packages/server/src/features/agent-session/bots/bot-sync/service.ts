import { z } from "zod";
import {
  SongBotDocumentSchema,
  SongBotsRequestSchema,
  SongBotsResultSchema,
  type SongBotsResult,
} from "@getpaseo/protocol/song-bots";
import {
  ChordsBotAssignmentError,
  removeChordsBotFromDocument,
} from "../agent-tools/management.js";

export const SONG_BOTS_MAX_BYTES = 4 * 1024 * 1024;
/** This service owns the document pair only; the global look has its own service and action. */
export type BotsDocumentResult = Extract<
  SongBotsResult,
  { type: "document" | "conflict" | "removed" }
>;
/** Real removal hook: delete the removed Bot's schedules before the document change is saved. */
export interface BotsScheduleRemovalPort {
  deleteForDot(dotId: string): Promise<{ deleted: number }>;
}
export const BotsStateSchema = z.strictObject({
  generation: z.number().int().safe().nonnegative(),
  document: SongBotDocumentSchema,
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
    | "SONG_BOTS_DENIED"
    | "SONG_BOTS_INVALID"
    | "SONG_BOTS_LIMIT"
    | "SONG_BOTS_UNAVAILABLE"
    | "SONG_BOTS_NOT_SYNCED"
    | "SONG_BOTS_REMOVAL_FAILED";
  constructor(
    code:
      | "SONG_BOTS_DENIED"
      | "SONG_BOTS_INVALID"
      | "SONG_BOTS_LIMIT"
      | "SONG_BOTS_UNAVAILABLE"
      | "SONG_BOTS_NOT_SYNCED"
      | "SONG_BOTS_REMOVAL_FAILED",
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
  ) {}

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
      if (!allowed) throw new BotsError("SONG_BOTS_DENIED");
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
          throw new BotsError("SONG_BOTS_INVALID");
        }
        if (bytes > SONG_BOTS_MAX_BYTES) throw new BotsError("SONG_BOTS_LIMIT");
        const parsed = SongBotsRequestSchema.safeParse(input);
        if (!parsed.success) throw new BotsError("SONG_BOTS_INVALID");
        const raw = await this.persistence.load();
        assertCurrent();
        const saved = BotsStateSchema.safeParse(
          raw ?? {
            generation: 0,
            document: { version: 1, bots: [], spaces: [], projects: [], chats: [] },
          },
        );
        // Corruption is unavailable; never replace it with an empty authoritative store.
        if (!saved.success) throw new BotsError("SONG_BOTS_UNAVAILABLE");
        let state = saved.data;
        const request = parsed.data;
        if (request.action === "save") {
          if (request.expectedGeneration !== state.generation)
            return { type: "conflict", generation: state.generation };
          if (state.generation === Number.MAX_SAFE_INTEGER) throw new BotsError("SONG_BOTS_LIMIT");
          const previous = state;
          state = { generation: state.generation + 1, document: request.document };
          if (Buffer.byteLength(JSON.stringify(state)) > SONG_BOTS_MAX_BYTES)
            throw new BotsError("SONG_BOTS_LIMIT");
          assertCurrent();
          await this.persistence.save(state, assertCurrent);
          changed = { previous, next: state };
          assertCurrent();
        } else if (request.action === "remove") {
          if (request.expectedGeneration !== state.generation)
            return { type: "conflict", generation: state.generation };
          if (state.generation === Number.MAX_SAFE_INTEGER) throw new BotsError("SONG_BOTS_LIMIT");
          let document = state.document;
          try {
            // A missing row is not a removal: nothing is deleted, including old schedules.
            document = removeChordsBotFromDocument(state.document, request.botId);
          } catch (error) {
            if (error instanceof ChordsBotAssignmentError && error.code === "CHORDS_BOT_NOT_SYNCED")
              throw new BotsError("SONG_BOTS_NOT_SYNCED");
            throw new BotsError("SONG_BOTS_INVALID");
          }
          let deletedSchedules = 0;
          try {
            deletedSchedules = (await this.schedules?.deleteForDot(request.botId))?.deleted ?? 0;
          } catch {
            // Keep the Bot row so the removal can be retried; no success is reported.
            throw new BotsError("SONG_BOTS_REMOVAL_FAILED");
          }
          assertCurrent();
          const previous = state;
          state = { generation: state.generation + 1, document };
          if (Buffer.byteLength(JSON.stringify(state)) > SONG_BOTS_MAX_BYTES)
            throw new BotsError("SONG_BOTS_LIMIT");
          await this.persistence.save(state, assertCurrent);
          changed = { previous, next: state };
          assertCurrent();
          return SongBotsResultSchema.parse({
            type: "removed",
            ...state,
            deletedSchedules,
          }) as BotsDocumentResult;
        }
        // Strict projection prevents extra persisted keys (credentials or runtime state) escaping.
        return SongBotsResultSchema.parse({
          type: "document",
          ...state,
        }) as BotsDocumentResult;
      } catch (error) {
        if (error instanceof BotsError) throw error;
        throw new BotsError("SONG_BOTS_UNAVAILABLE");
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
