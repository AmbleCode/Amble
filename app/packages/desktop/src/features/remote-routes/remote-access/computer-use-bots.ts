import { z } from "zod";

/** The Bot switch for this Windows computer, sent over the computer-use owner call (ADR-0398). */
export const ComputerUseBotsRequestSchema = z.union([
  z.object({ listBots: z.literal(true) }).strict(),
  z.object({ agentId: z.string().min(1).max(160), botEnabled: z.boolean() }).strict(),
]);
