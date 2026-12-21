// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { z } from "zod";

export const MEMORY_FACT_MAX_LENGTH = 2000;
export const MEMORY_MAX_ACTIVE_FACTS = 500;
export const MEMORY_MAX_ARCHIVED_FACTS = 500;
export const MEMORY_MAX_ID_LENGTH = 200;
export const MEMORY_MAX_SPACE_ID_LENGTH = 512;

/** One stored fact. Text is a single line so one note is one bullet in Markdown. */
export const MemoryFactTextSchema = z
  .string()
  .min(1)
  .max(MEMORY_FACT_MAX_LENGTH)
  .refine((text) => text.trim().length > 0 && !/[\r\n]/.test(text), {
    message: "A memory fact must be a single non-empty line.",
  });

export const MemoryFactSchema = z.strictObject({
  id: z.string().min(1).max(MEMORY_MAX_ID_LENGTH),
  text: MemoryFactTextSchema,
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  source: z.enum(["owner", "bot", "import"]).optional(),
  archivedAt: z.number().int().nonnegative().optional(),
});
export type MemoryFact = z.infer<typeof MemoryFactSchema>;
export type MemoryFactSource = NonNullable<MemoryFact["source"]>;

export const MemoryScopeSchema = z.enum(["isolated", "shared"]);
export type MemoryScope = z.infer<typeof MemoryScopeSchema>;

export const MemoryDocSchema = z
  .strictObject({
    version: z.literal(1),
    botId: z.string().min(1).max(MEMORY_MAX_ID_LENGTH),
    spaceId: z.string().min(1).max(MEMORY_MAX_SPACE_ID_LENGTH).nullable(),
    scope: MemoryScopeSchema,
    facts: z.array(MemoryFactSchema).max(MEMORY_MAX_ACTIVE_FACTS),
    archived: z.array(MemoryFactSchema).max(MEMORY_MAX_ARCHIVED_FACTS),
  })
  .refine((doc) => doc.scope !== "shared" || doc.spaceId !== null, {
    message: "A shared memory doc needs a Space id.",
    path: ["spaceId"],
  })
  .refine(
    (doc) => {
      const ids = new Set<string>();
      for (const fact of [...doc.facts, ...doc.archived]) {
        if (ids.has(fact.id)) return false;
        ids.add(fact.id);
      }
      return true;
    },
    { message: "Fact ids must be unique within a memory doc.", path: ["facts"] },
  );
export type MemoryDoc = z.infer<typeof MemoryDocSchema>;

export interface MemoryDocIdentity {
  botId: string;
  spaceId: string | null;
  scope: MemoryScope;
}

/** Stable store key: one isolated doc per Bot, one shared doc per Bot and Space. */
export function docKey({ botId, spaceId, scope }: MemoryDocIdentity): string {
  return `${botId}:${scope === "shared" ? `space:${spaceId ?? ""}` : "isolated"}`;
}
