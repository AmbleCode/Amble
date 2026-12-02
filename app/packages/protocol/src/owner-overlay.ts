import { z } from "zod";

/**
 * Owner-chosen VPN/overlay adapter (ADR-0323). Requests are Owner only. These shapes travel
 * only to peers that asked for them, so older hosts and clients never parse them.
 */
export const OwnerOverlayAdapterChoiceSchema = z
  .object({ interfaceName: z.string().min(1).max(200), address: z.string().min(1).max(45) })
  .strict();
export type OwnerOverlayAdapterChoice = z.infer<typeof OwnerOverlayAdapterChoiceSchema>;

/** `adapter: null` returns to automatic Tailscale/WireGuard detection. Never turns reconnect on. */
export const OwnerOverlayAdapterRequestSchema = z.union([
  z.object({ list: z.literal(true) }).strict(),
  z.object({ adapter: OwnerOverlayAdapterChoiceSchema.nullable() }).strict(),
]);
export type OwnerOverlayAdapterRequest = z.infer<typeof OwnerOverlayAdapterRequestSchema>;

/** Not strict: a later host may add fields without breaking this reader. */
export const OwnerOverlayAdapterStateSchema = z.object({
  adapters: z
    .array(
      z.object({
        interfaceName: z.string().min(1).max(200),
        address: z.string().min(1).max(45),
        /** The source range the reconnect listener admits, as `network/prefix`. */
        peers: z.string().max(40),
      }),
    )
    .max(256),
  selected: OwnerOverlayAdapterChoiceSchema.nullable(),
  restartRequired: z.boolean(),
  /** Diagnostic for a refused request or an unusable saved selection. */
  code: z.string().max(80).optional(),
});
export type OwnerOverlayAdapterState = z.infer<typeof OwnerOverlayAdapterStateSchema>;
