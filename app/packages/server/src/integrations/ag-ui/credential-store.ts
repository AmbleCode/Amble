import { existsSync, lstatSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { writePrivateFileAtomicSync } from "../../server/private-files.js";
import { AG_UI_DIAGNOSTIC_CODES, AgUiError } from "./errors.js";

const ID = /^[a-z][a-z0-9-]{0,63}$/;
const MAX_TOKEN = 8192;

/**
 * Host-private endpoint credentials: one owner-only file per provider under the Amble home.
 * Same primitive the other host-held credentials use (writePrivateFileAtomicSync). Only the
 * code that sends the request calls read; nothing returns a token to a client.
 */
export function createAgUiCredentialStore(paseoHome: string) {
  const directory = path.join(paseoHome, "ag-ui", "credentials");
  const file = (providerId: string) => {
    if (!ID.test(providerId)) throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID);
    return path.join(directory, `${providerId}.token`);
  };
  return {
    has(providerId: string): boolean {
      return existsSync(file(providerId));
    },
    write(providerId: string, token: string): void {
      if (!/^[\x21-\x7e]+$/.test(token) || token.length > MAX_TOKEN) {
        throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID);
      }
      const target = file(providerId);
      if (existsSync(target) && lstatSync(target).isSymbolicLink()) {
        throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID);
      }
      writePrivateFileAtomicSync(target, token, { ownerOnlyAcl: true });
    },
    read(providerId: string): string | null {
      const target = file(providerId);
      if (!existsSync(target)) return null;
      if (lstatSync(target).isSymbolicLink() || statSync(target).size > MAX_TOKEN) {
        throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.CREDENTIAL_MISSING);
      }
      const token = readFileSync(target, "utf8").trim();
      return token || null;
    },
    remove(providerId: string): void {
      rmSync(file(providerId), { force: true });
    },
  };
}
export type AgUiCredentialStore = ReturnType<typeof createAgUiCredentialStore>;
