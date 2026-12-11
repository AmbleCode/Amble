import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  ensurePrivateDirectory,
  writePrivateFileAtomicSync,
} from "../../../server/private-files.js";

const AuthSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bearer") }),
  // The header names an API key is conventionally sent in, as in the source.
  z.object({
    type: z.literal("header"),
    header: z
      .string()
      .max(64)
      .regex(/^(?:x-[a-z0-9-]+|api-key)$/),
  }),
]);

const HttpsOriginSchema = z
  .string()
  .max(256)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && url.origin === value;
    } catch {
      return false;
    }
  });

export const ApiKeyDefinitionSchema = z.object({
  name: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  secretId: z.string().uuid(),
  origin: HttpsOriginSchema,
  auth: AuthSchema,
  /** Whether the agent may read reply text, not only the status. */
  readable: z.boolean(),
});
export type ApiKeyDefinition = z.infer<typeof ApiKeyDefinitionSchema>;

const StateSchema = z.object({
  version: z.literal(1),
  token: z.string().max(4096).optional(),
  serverUrl: HttpsOriginSchema.optional(),
  keys: z.array(ApiKeyDefinitionSchema).max(64),
});
export type ApiKeyState = z.infer<typeof StateSchema>;

const EMPTY: ApiKeyState = { version: 1, keys: [] };
const AAD = Buffer.from("amble-api-keys:v1");

export interface ApiKeyStore {
  read(): Promise<ApiKeyState>;
  write(state: ApiKeyState): Promise<void>;
}

/**
 * The access token and the owner's key definitions, in one owner-only file encrypted with
 * AES-256-GCM under a separate owner-only key file. The key values themselves are never stored.
 */
export function createApiKeyStore(ambleHome: string): ApiKeyStore {
  const directory = path.join(ambleHome, "api-keys");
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
    async read() {
      const bytes = await optional(statePath);
      if (!bytes) return EMPTY;
      const key = await optional(keyPath);
      if (!key) throw new Error("API key store is unreadable.");
      const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
      decipher.setAAD(AAD);
      decipher.setAuthTag(bytes.subarray(12, 28));
      const plain = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
      return StateSchema.parse(JSON.parse(plain.toString("utf8")));
    },
    async write(state) {
      const record = StateSchema.parse(state);
      ensurePrivateDirectory(directory);
      let key = await optional(keyPath);
      if (!key) {
        key = randomBytes(32);
        writePrivateFileAtomicSync(keyPath, key, { ownerOnlyAcl: true });
      }
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(AAD);
      const encrypted = Buffer.concat([
        cipher.update(JSON.stringify(record), "utf8"),
        cipher.final(),
      ]);
      writePrivateFileAtomicSync(statePath, Buffer.concat([iv, cipher.getAuthTag(), encrypted]), {
        ownerOnlyAcl: true,
      });
    },
  };
}
