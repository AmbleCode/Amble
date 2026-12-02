import { PreviewOfferSchema } from "@getpaseo/protocol/client-preview";
import { NativePreviewShareSchema } from "@getpaseo/protocol/native-preview";
import { app, safeStorage } from "electron";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
export const Offer = PreviewOfferSchema;
const Connection = z.object({
  connectionId: z.string(),
  label: z.string(),
  credential: z.string(),
  offer: Offer,
  nativePreview: NativePreviewShareSchema.optional(),
  previewIdleSettings: z.literal(true).optional(),
});
export type Connection = z.infer<typeof Connection>;
export function requireSecureStorage() {
  if (
    !safeStorage.isEncryptionAvailable() ||
    (process.platform === "linux" && safeStorage.getSelectedStorageBackend() === "basic_text")
  )
    throw new Error("PREVIEW_SECURE_STORAGE_UNAVAILABLE");
}
function storePath() {
  return path.join(app.getPath("userData"), "private-preview-connections.enc");
}
export function connections(): Connection[] {
  if (!existsSync(storePath())) return [];
  requireSecureStorage();
  return z
    .array(Connection)
    .max(256)
    .parse(JSON.parse(safeStorage.decryptString(readFileSync(storePath()))));
}
export function save(savedConnections: Connection[]) {
  requireSecureStorage();
  const target = storePath(),
    temporary = target + ".tmp";
  writeFileSync(temporary, safeStorage.encryptString(JSON.stringify(savedConnections)), {
    mode: 0o600,
  });
  renameSync(temporary, target);
}
