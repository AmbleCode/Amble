import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/** One finished reply. A null field is one the provider did not report. */
export const ReplySchema = z.object({
  at: z.string(),
  agentId: z.string(),
  title: z.string().nullable(),
  provider: z.string(),
  model: z.string().nullable(),
  tokens: z.string().nullable(),
  cache: z.string().nullable(),
  cost: z.string().nullable(),
  costUsd: z.number().nonnegative().nullable(),
});
export type Reply = z.infer<typeof ReplySchema>;

export const ledgerRead = defineRpc({
  name: "ledger.read",
  input: z.object({ since: z.string() }),
  output: z.object({
    replies: z.number(),
    /** How many of `replies` came with a cost. */
    priced: z.number(),
    /** Null when no reply came with a cost. */
    costUsd: z.number().nullable(),
    /** Newest first. */
    recent: z.array(ReplySchema),
  }),
});
