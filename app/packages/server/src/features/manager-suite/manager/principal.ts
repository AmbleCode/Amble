import { z } from "zod";

const Id = z.string().min(1).max(256);
export const ManagerDurablePrincipalSchema = z
  .object({
    principalKey: Id,
    principalId: Id.optional(),
    authorityKey: Id,
    durable: z.literal(true),
  })
  .strict();
