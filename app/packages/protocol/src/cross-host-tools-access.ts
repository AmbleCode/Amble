// Cross-host tool access admission RPC (Amble-owned).
// Amble-owned protocol additions.
// messages.ts imports these and adds them to its unions.
import { z } from "zod";

// COMPAT(crossHostToolAccess): V1 remains Free; updated clients check only the
// initiating host. Keep old-peer behavior until a dated paid-policy rollout.
export const CrossHostToolsAccessRequestSchema = z
  .object({
    type: z.literal("cross.host.tools.access.request"),
    requestId: z.string().min(1).max(128),
  })
  .strict();
export const CrossHostToolsAccessResponseSchema = z.object({
  type: z.literal("cross.host.tools.access.response"),
  payload: z
    .object({
      requestId: z.string().min(1).max(128),
      allowed: z.boolean(),
      code: z.literal("CROSS_HOST_PAID_REQUIRED").optional(),
    })
    .strict(),
});
