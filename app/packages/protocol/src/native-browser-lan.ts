import { z } from "zod";

export const NATIVE_BROWSER_LAN_PROOF_CONTEXT = "amble.browser.preview.native-lan.v1";
export const NATIVE_BROWSER_LAN_PROOF_WINDOW_MS = 30_000;
export const NATIVE_PREVIEW_CREDENTIAL_CONTEXT = "amble.preview.native.v1";
const id = z
  .string()
  .min(1)
  .max(200)
  .refine((value) =>
    Array.from(value).every((character) => {
      const code = character.charCodeAt(0);
      return code >= 32 && code !== 127;
    }),
  );
const deviceIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,200}$/);
export const NativeBrowserLanBindingSchema = z
  .object({
    serverId: id,
    deviceId: deviceIdSchema,
    projectId: id,
    workspaceId: id,
    scriptName: id,
    targetId: id,
    grant: z.enum(["view", "control"]),
  })
  .strict();
export type NativeBrowserLanBinding = z.infer<typeof NativeBrowserLanBindingSchema>;
const windowSchema = z.number().int().nonnegative().max(999_999_999_999);
export const NativeBrowserLanProofSchema = z
  .string()
  .max(300)
  .regex(/^np1\.[A-Za-z0-9_-]{1,200}\.(?:0|[1-9][0-9]{0,11})\.[A-Za-z0-9_-]{43}$/)
  .transform((value) => {
    const [, deviceId = "", window = "", signature = ""] = value.split(".");
    return { deviceId, window: Number(window), signature };
  });

/** Canonical full grant binding; delimiters inside IDs cannot alias another scope. */
export function nativeBrowserLanProofMessage(raw: NativeBrowserLanBinding, window: number): string {
  const binding = NativeBrowserLanBindingSchema.parse(raw);
  windowSchema.parse(window);
  return `${NATIVE_BROWSER_LAN_PROOF_CONTEXT}\0${JSON.stringify([
    binding.serverId,
    binding.deviceId,
    binding.projectId,
    binding.workspaceId,
    binding.scriptName,
    binding.targetId,
    binding.grant,
    window,
  ])}`;
}
export function nativeBrowserLanProofToken(
  deviceId: string,
  window: number,
  signature: string,
): string {
  windowSchema.parse(window);
  const token = `np1.${deviceId}.${window}.${signature}`;
  NativeBrowserLanProofSchema.parse(token);
  return token;
}
