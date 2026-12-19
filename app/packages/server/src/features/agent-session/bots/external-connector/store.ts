// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  ensurePrivateDirectory,
  writePrivateFileAtomicSync,
} from "../../../../server/private-files.js";
import {
  EMPTY_EXTERNAL_CONNECTOR_STATE,
  ExternalConnectorError,
  ExternalConnectorStateSchema,
  type ExternalConnectorState,
} from "./contracts.js";

const AAD = Buffer.from("amble-external-connector:v1");
const MAX_STATE_BYTES = 8 * 1024 * 1024;

/**
 * One host-owned encrypted state file. Bot tokens and consent keys are stored
 * only as salted hashes; wake tokens, OAuth pending/code/token material and
 * event subscription secrets are in-memory values persisted only inside the
 * AES-256-GCM envelope under a separate owner-only key file.
 */
export function createExternalConnectorStore(directory: string) {
  const keyPath = path.join(directory, "store.key");
  const statePath = path.join(directory, "state.enc");

  async function optional(file: string): Promise<Buffer | null> {
    try {
      return await readFile(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  return {
    async load(): Promise<ExternalConnectorState> {
      const bytes = await optional(statePath);
      if (!bytes) return structuredClone(EMPTY_EXTERNAL_CONNECTOR_STATE);
      if (bytes.length > MAX_STATE_BYTES + 64) {
        throw new ExternalConnectorError("EXTERNAL_BOTS_UNAVAILABLE", "State is too large");
      }
      try {
        const key = await optional(keyPath);
        if (!key || key.length !== 32 || bytes.length < 28) throw new Error("unreadable");
        const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
        decipher.setAAD(AAD);
        decipher.setAuthTag(bytes.subarray(12, 28));
        const plain = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
        if (plain.length > MAX_STATE_BYTES) throw new Error("too large");
        return ExternalConnectorStateSchema.parse(JSON.parse(plain.toString("utf8")));
      } catch {
        throw new ExternalConnectorError("EXTERNAL_BOTS_UNAVAILABLE", "State is unreadable");
      }
    },
    async save(state: ExternalConnectorState): Promise<void> {
      const record = ExternalConnectorStateSchema.parse(state);
      const plain = Buffer.from(JSON.stringify(record), "utf8");
      if (plain.length > MAX_STATE_BYTES) {
        throw new ExternalConnectorError("EXTERNAL_BOTS_LIMIT", "State is too large");
      }
      try {
        ensurePrivateDirectory(directory);
        let key = await optional(keyPath);
        if (!key) {
          key = randomBytes(32);
          writePrivateFileAtomicSync(keyPath, key, { ownerOnlyAcl: true });
        }
        if (key.length !== 32) throw new Error("bad key");
        const iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", key, iv);
        cipher.setAAD(AAD);
        const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
        writePrivateFileAtomicSync(statePath, Buffer.concat([iv, cipher.getAuthTag(), encrypted]), {
          ownerOnlyAcl: true,
        });
      } catch (error) {
        if (error instanceof ExternalConnectorError) throw error;
        throw new ExternalConnectorError("EXTERNAL_BOTS_UNAVAILABLE", "State could not be saved");
      }
    },
  };
}

export type ExternalConnectorStore = ReturnType<typeof createExternalConnectorStore>;
