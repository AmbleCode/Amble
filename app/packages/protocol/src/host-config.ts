import { z } from "zod";
export {
  RemoteDesktopStreamAppSchema,
  RemoteDesktopEncoderSchema,
  RemoteDesktopConfigSchema,
  RemoteDesktopConfigPatchSchema,
  OrchestrationModelRefSchema,
  type RemoteDesktopStreamApp,
  type RemoteDesktopEncoder,
  type RemoteDesktopConfig,
  type RemoteDesktopConfigPatch,
  type OrchestrationModelRef,
} from "./host-settings.js";

const privateAddress = z
  .string()
  .max(15)
  .refine((value) => {
    if (!/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(value)) return false;
    const octets = value.split(".").map(Number);
    return (
      octets.every((part) => part <= 255) &&
      (octets[0] === 10 ||
        (octets[0] === 172 && octets[1]! >= 16 && octets[1]! <= 31) ||
        (octets[0] === 192 && octets[1] === 168))
    );
  });
export const OwnerLanSelectionSchema = z
  .object({
    interfaceName: z.string().trim().min(1).max(200),
    address: privateAddress,
    port: z.number().int().min(1).max(65535),
  })
  .strict();
export const OwnerLanConfigSchema = z.discriminatedUnion("enabled", [
  z.object({ enabled: z.literal(false) }).strict(),
  OwnerLanSelectionSchema.extend({ enabled: z.literal(true) }).strict(),
]);
export type OwnerLanSelection = z.infer<typeof OwnerLanSelectionSchema>;
export type OwnerLanConfig = z.infer<typeof OwnerLanConfigSchema>;
