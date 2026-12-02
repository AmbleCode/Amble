import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { existsSync, linkSync, lstatSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { writePrivateFileAtomicSync } from "../../../../server/private-files.js";
import { findOAuthService } from "../catalog.js";
import { ServiceConnectionError } from "../errors.js";

const CredentialSchema = z.object({
  accessToken: z
    .string()
    .min(1)
    .max(16384)
    .regex(/^[\x21-\x7e]+$/),
  refreshToken: z.string().min(1).max(16384).optional(),
  expiresAt: z.number().finite().positive(),
  scopes: z.array(z.string().max(256)).max(32),
  connectedAt: z.string().datetime(),
  accountLabel: z.string().min(1).max(256).optional(),
});
export type OAuthCredential = z.infer<typeof CredentialSchema>;

/** Host-local encryption. The key and ciphertext are separate owner-only files. */
export function createOAuthCredentialStore(paseoHome: string) {
  const directory = path.join(paseoHome, "service-connections");
  const keyPath = path.join(directory, "credentials.key");
  function credentialPath(providerId: string) {
    if (!findOAuthService(providerId))
      throw new ServiceConnectionError("CONNECTIONS_UNKNOWN_PROVIDER");
    return path.join(directory, `${providerId}.enc`);
  }
  function readBounded(file: string, limit: number): Buffer {
    if (lstatSync(file).isSymbolicLink() || statSync(file).size > limit) throw new Error();
    const data = readFileSync(file);
    if (data.length > limit) throw new Error();
    return data;
  }
  function key(create: boolean): Buffer {
    if (!existsSync(keyPath) && create) {
      const temporary = path.join(directory, `.key-${randomUUID()}`);
      try {
        writePrivateFileAtomicSync(temporary, randomBytes(32), { ownerOnlyAcl: true });
        try {
          linkSync(temporary, keyPath);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        }
      } finally {
        rmSync(temporary, { force: true });
      }
    }
    const bytes = readBounded(keyPath, 32);
    if (bytes.length !== 32) throw new Error();
    return bytes;
  }
  return {
    revision(providerId: string): string {
      const marker = `${credentialPath(providerId)}.revision`;
      try {
        return existsSync(marker) ? readBounded(marker, 64).toString("utf8") : "initial";
      } catch {
        throw new ServiceConnectionError("CONNECTIONS_STORAGE_UNAVAILABLE");
      }
    },
    read(providerId: string): OAuthCredential | null {
      const file = credentialPath(providerId);
      try {
        if (!existsSync(file)) return null;
        const bytes = readBounded(file, 65536);
        if (bytes.length < 29) throw new Error();
        const decipher = createDecipheriv("aes-256-gcm", key(false), bytes.subarray(0, 12));
        decipher.setAAD(Buffer.from(`amble-service-connection:v1:${providerId}`));
        decipher.setAuthTag(bytes.subarray(12, 28));
        const plaintext = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
        return CredentialSchema.parse(JSON.parse(plaintext.toString("utf8")));
      } catch {
        throw new ServiceConnectionError("CONNECTIONS_STORAGE_UNAVAILABLE");
      }
    },
    write(providerId: string, credential: OAuthCredential): void {
      const file = credentialPath(providerId);
      try {
        const parsed = CredentialSchema.parse(credential);
        if (existsSync(file) && lstatSync(file).isSymbolicLink()) throw new Error();
        const iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", key(true), iv);
        cipher.setAAD(Buffer.from(`amble-service-connection:v1:${providerId}`));
        const encrypted = Buffer.concat([
          cipher.update(JSON.stringify(parsed), "utf8"),
          cipher.final(),
        ]);
        writePrivateFileAtomicSync(`${file}.revision`, randomUUID(), { ownerOnlyAcl: true });
        writePrivateFileAtomicSync(file, Buffer.concat([iv, cipher.getAuthTag(), encrypted]), {
          ownerOnlyAcl: true,
        });
      } catch {
        throw new ServiceConnectionError("CONNECTIONS_STORAGE_UNAVAILABLE");
      }
    },
    remove(providerId: string): void {
      const file = credentialPath(providerId);
      try {
        // A tombstone invalidates pending connects/refreshes, including other sessions.
        writePrivateFileAtomicSync(`${file}.revision`, randomUUID(), { ownerOnlyAcl: true });
        rmSync(file, { force: true });
      } catch {
        throw new ServiceConnectionError("CONNECTIONS_STORAGE_UNAVAILABLE");
      }
    },
  };
}
export type OAuthCredentialStore = ReturnType<typeof createOAuthCredentialStore>;
