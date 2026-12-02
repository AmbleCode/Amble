import { z } from "zod";

// COMPAT(songPetLibrary): the host-owned library of sprite sheets a person imported for their Bots.
// Optional and owner-only. Hosts without it advertise no flag and receive no request; clients
// without it never see the new `mascot` Bot field (it is projected away).

/** Largest sheet the library keeps. Sheets travel as base64 inside one bounded session message. */
export const SONG_PET_MAX_SHEET_BYTES = 4 * 1024 * 1024;
export const SONG_PET_MAX_PETS = 40;
const MAX_BASE64_CHARS = Math.ceil(SONG_PET_MAX_SHEET_BYTES / 3) * 4;

/** One bare path segment, so a stored id can never address anything outside the library. */
export const SongPetIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/);
const mime = z.enum(["image/png", "image/webp"]);
const dimension = z.number().int().safe().positive().max(16384);

export const SongPetEntrySchema = z.strictObject({
  id: SongPetIdSchema,
  name: z.string().min(1).max(40),
  mime,
  width: dimension,
  height: dimension,
  bytes: z.number().int().safe().positive().max(SONG_PET_MAX_SHEET_BYTES),
  /** SHA-256 of the sheet bytes, hex. A client re-downloads a sheet only when this changes. */
  revision: z.string().regex(/^[0-9a-f]{64}$/),
  createdAt: z.number().int().safe().nonnegative(),
});

export const SongPetsRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({ action: z.literal("get"), id: SongPetIdSchema }),
  // Idempotent upsert of one sheet by id.
  z.strictObject({
    action: z.literal("put"),
    id: SongPetIdSchema,
    name: z.string().min(1).max(40),
    mime,
    width: dimension,
    height: dimension,
    createdAt: z.number().int().safe().nonnegative(),
    data: z.string().min(1).max(MAX_BASE64_CHARS),
  }),
  z.strictObject({ action: z.literal("remove"), id: SongPetIdSchema }),
]);

export const SongPetsResultSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("list"),
    pets: z.array(SongPetEntrySchema).max(SONG_PET_MAX_PETS),
  }),
  z.strictObject({ type: z.literal("pet"), pet: SongPetEntrySchema, data: z.string() }),
  z.strictObject({ type: z.literal("saved"), pet: SongPetEntrySchema }),
  z.strictObject({ type: z.literal("removed"), id: SongPetIdSchema }),
]);

export const SONG_PETS_ERRORS = [
  "SONG_PETS_DENIED",
  "SONG_PETS_INVALID",
  "SONG_PETS_LIMIT",
  "SONG_PETS_NOT_FOUND",
  "SONG_PETS_UNAVAILABLE",
] as const;

export const SongPetsSessionRequestSchema = z.strictObject({
  type: z.literal("song.pets.request"),
  requestId: z.string().min(1).max(200),
  request: SongPetsRequestSchema,
});
export const SongPetsSessionResponseSchema = z.strictObject({
  type: z.literal("song.pets.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: SongPetsResultSchema.nullable(),
    error: z.enum(SONG_PETS_ERRORS).nullable(),
  }),
});

/**
 * COMPAT(songPetsChanged, ADR-0189): sent unasked when the host's pet library changes (an agent's
 * add_pet, an import or a removal from any device). It carries nothing: the client reads the list
 * again. Only clients advertising `song_pets_changed_v1` receive it.
 */
export const SongPetsChangedMessageSchema = z.strictObject({
  type: z.literal("song.pets.changed"),
  payload: z.strictObject({}),
});

export type SongPetEntry = z.infer<typeof SongPetEntrySchema>;
export type SongPetsRequest = z.infer<typeof SongPetsRequestSchema>;
export type SongPetsResult = z.infer<typeof SongPetsResultSchema>;
export type SongPetsError = (typeof SONG_PETS_ERRORS)[number];
