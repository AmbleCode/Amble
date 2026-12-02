import {
  SONG_PET_MAX_PETS,
  SONG_PET_MAX_SHEET_BYTES,
  SongPetEntrySchema,
  SongPetsRequestSchema,
  SongPetsResultSchema,
  type SongPetEntry,
  type SongPetsError as SongPetsErrorCode,
  type SongPetsResult,
} from "@getpaseo/protocol/song-pets";
import { decodeBase64, isSheetGrid, readSheetSize, sheetRevision } from "./sheet.js";

/** Bounds one request: a full sheet in base64 plus its small envelope. */
export const SONG_PETS_MAX_REQUEST_BYTES = Math.ceil(SONG_PET_MAX_SHEET_BYTES / 3) * 4 + 4096;

export class BotsPetsError extends Error {
  readonly code: SongPetsErrorCode;
  constructor(code: SongPetsErrorCode) {
    super(code);
    this.code = code;
  }
}

export interface BotsPetsAccess {
  actor: string;
  current(): boolean;
}

/** Where sheets live. Implementations never accept a path from a client; they key on a validated id. */
export interface BotsPetsStore {
  list(): Promise<SongPetEntry[]>;
  read(id: string): Promise<{ pet: SongPetEntry; bytes: Buffer } | null>;
  write(pet: SongPetEntry, bytes: Buffer, assertCurrent: () => void): Promise<void>;
  remove(id: string): Promise<boolean>;
}

/** One host-owned serial writer for the pet library. Owner only, like the Bots it serves. */
export class BotsPetsService {
  private tail: Promise<unknown> = Promise.resolve();
  private readonly listeners = new Set<() => void>();
  constructor(private readonly store: BotsPetsStore) {}

  /** Called after a save or removal succeeds, from any caller. Returns the way to stop listening. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        /* A listener never fails a library write. */
      }
    }
  }

  execute(
    access: BotsPetsAccess | null,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<SongPetsResult> {
    const assertCurrent = () => {
      let allowed = false;
      try {
        allowed = !!access && access.actor === "owner" && !signal?.aborted && access.current();
      } catch {
        /* An unreadable live role is denied. */
      }
      if (!allowed) throw new BotsPetsError("SONG_PETS_DENIED");
    };
    // Authenticate before touching even the shape of a supplied payload.
    try {
      assertCurrent();
    } catch (error) {
      return Promise.reject(error);
    }
    const run = this.tail.then(async (): Promise<SongPetsResult> => {
      assertCurrent();
      try {
        return await this.handle(input, assertCurrent);
      } catch (error) {
        if (error instanceof BotsPetsError) throw error;
        throw new BotsPetsError("SONG_PETS_UNAVAILABLE");
      }
    });
    this.tail = run.catch(() => {});
    return run;
  }

  private async handle(input: unknown, assertCurrent: () => void): Promise<SongPetsResult> {
    let bytes: number;
    try {
      bytes = Buffer.byteLength(JSON.stringify(input));
    } catch {
      throw new BotsPetsError("SONG_PETS_INVALID");
    }
    if (bytes > SONG_PETS_MAX_REQUEST_BYTES) throw new BotsPetsError("SONG_PETS_LIMIT");
    const parsed = SongPetsRequestSchema.safeParse(input);
    if (!parsed.success) throw new BotsPetsError("SONG_PETS_INVALID");
    const request = parsed.data;
    if (request.action === "list") {
      const pets = (await this.store.list()).sort((a, b) => a.createdAt - b.createdAt);
      assertCurrent();
      return SongPetsResultSchema.parse({ type: "list", pets });
    }
    if (request.action === "get") {
      const found = await this.store.read(request.id);
      assertCurrent();
      if (!found) throw new BotsPetsError("SONG_PETS_NOT_FOUND");
      // A sheet that no longer matches its recorded revision is damaged, never served.
      if (sheetRevision(found.bytes) !== found.pet.revision)
        throw new BotsPetsError("SONG_PETS_UNAVAILABLE");
      return SongPetsResultSchema.parse({
        type: "pet",
        pet: found.pet,
        data: found.bytes.toString("base64"),
      });
    }
    if (request.action === "remove") {
      await this.store.remove(request.id);
      assertCurrent();
      this.changed();
      return SongPetsResultSchema.parse({ type: "removed", id: request.id });
    }
    const sheet = decodeBase64(request.data);
    if (!sheet || sheet.length === 0) throw new BotsPetsError("SONG_PETS_INVALID");
    if (sheet.length > SONG_PET_MAX_SHEET_BYTES) throw new BotsPetsError("SONG_PETS_LIMIT");
    // The bytes must be the image they claim, at the size they claim, laid out as a sheet.
    const size = readSheetSize(sheet, request.mime);
    if (
      !size ||
      size.width !== request.width ||
      size.height !== request.height ||
      !isSheetGrid(size.width, size.height)
    )
      throw new BotsPetsError("SONG_PETS_INVALID");
    const existing = await this.store.list();
    assertCurrent();
    if (existing.length >= SONG_PET_MAX_PETS && !existing.some((pet) => pet.id === request.id))
      throw new BotsPetsError("SONG_PETS_LIMIT");
    const pet = SongPetEntrySchema.parse({
      id: request.id,
      name: request.name,
      mime: request.mime,
      width: size.width,
      height: size.height,
      bytes: sheet.length,
      revision: sheetRevision(sheet),
      createdAt: request.createdAt,
    });
    await this.store.write(pet, sheet, assertCurrent);
    assertCurrent();
    this.changed();
    return SongPetsResultSchema.parse({ type: "saved", pet });
  }
}
