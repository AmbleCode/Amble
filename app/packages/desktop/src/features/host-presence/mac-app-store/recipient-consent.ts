import { ipcMain, type IpcMainInvokeEvent } from "electron";
import {
  RecipientConsentRegistry,
  RECIPIENT_DISCLOSURE_VERSION,
} from "@getpaseo/server/host-distribution";

export function createRecipientConsentHandler(
  registry: Pick<RecipientConsentRegistry, "list" | "decide">,
  trusted: (event: unknown) => boolean,
) {
  return async (event: unknown, input: unknown) => {
    if (!trusted(event)) throw new Error("MAC_APP_STORE_RECIPIENT_AUTH_REQUIRED");
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw new Error("MAC_APP_STORE_RECIPIENT_REQUEST_INVALID");
    const value = input as Record<string, unknown>;
    if (value.action === "list" && Object.keys(value).length === 1) {
      try {
        return await registry.list();
      } catch {
        throw new Error("MAC_APP_STORE_RECIPIENT_STATE_INVALID");
      }
    }
    if (
      value.action !== "decide" ||
      Object.keys(value).sort().join(",") !== "action,disclosureVersion,granted,id" ||
      typeof value.id !== "string" ||
      !/^[a-f0-9]{64}$/.test(value.id) ||
      typeof value.granted !== "boolean" ||
      value.disclosureVersion !== RECIPIENT_DISCLOSURE_VERSION
    )
      throw new Error("MAC_APP_STORE_RECIPIENT_REQUEST_INVALID");
    try {
      await registry.decide(value.id, value.granted);
      return await registry.list();
    } catch {
      throw new Error("MAC_APP_STORE_RECIPIENT_STATE_INVALID");
    }
  };
}

export function registerRecipientConsentIpc(
  home: string,
  trusted: (event: IpcMainInvokeEvent) => boolean,
): () => void {
  const handler = createRecipientConsentHandler(
    new RecipientConsentRegistry(home),
    trusted as (event: unknown) => boolean,
  );
  ipcMain.handle("lyre:store-recipient-consent", handler);
  return () => ipcMain.removeHandler("lyre:store-recipient-consent");
}
