import { z } from "zod";
import { SharedBotSpecialistSchema } from "@getpaseo/protocol/bot-specialists";

export interface BotsSpecialistsAccess {
  role: "owner" | "developer";
  current(): boolean;
  allowsProject(projectId: string): Promise<boolean>;
}
export const BotsSpecialistsStateSchema = z.strictObject({
  version: z.literal(1),
  records: z.array(SharedBotSpecialistSchema).max(256),
  receipts: z
    .array(
      z.strictObject({
        requestId: z.string().min(1).max(120),
        digest: z.string().regex(/^[a-f0-9]{64}$/),
        record: SharedBotSpecialistSchema,
      }),
    )
    .max(256),
});
export type BotsSpecialistsState = z.infer<typeof BotsSpecialistsStateSchema>;
export interface BotsSpecialistsPersistence {
  load(): Promise<unknown | null>;
  save(state: BotsSpecialistsState): Promise<void>;
}
export class BotsSpecialistsError extends Error {
  constructor(
    readonly code:
      | "SONG_SPECIALISTS_DENIED"
      | "SONG_SPECIALISTS_INVALID"
      | "SONG_SPECIALISTS_CONFLICT"
      | "SONG_SPECIALISTS_LIMIT"
      | "SONG_SPECIALISTS_UNAVAILABLE",
  ) {
    super(code);
    this.name = "BotSpecialistsError";
  }
}
