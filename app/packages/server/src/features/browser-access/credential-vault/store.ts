// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from "node:crypto";
// Mirrors the existing origin-locked site-login store: small owner-only credential records are
// read and written synchronously at this local boundary.
// oxlint-disable-next-line paseo/no-sync-io
import {
  // oxlint-disable-next-line paseo/no-sync-io -- small owner-only credential store, mirrors site-logins
  existsSync,
  // oxlint-disable-next-line paseo/no-sync-io -- small owner-only credential store, mirrors site-logins
  linkSync,
  // oxlint-disable-next-line paseo/no-sync-io -- small owner-only credential store, mirrors site-logins
  lstatSync,
  // oxlint-disable-next-line paseo/no-sync-io -- small owner-only credential store, mirrors site-logins
  readFileSync,
  // oxlint-disable-next-line paseo/no-sync-io -- small owner-only credential store, mirrors site-logins
  readdirSync,
  // oxlint-disable-next-line paseo/no-sync-io -- small owner-only credential store, mirrors site-logins
  rmSync,
} from "node:fs";
import path from "node:path";
import {
  ensurePrivateDirectory,
  writePrivateFileAtomicSync,
} from "../../../server/private-files.js";
import {
  CredentialIdSchema,
  CredentialSchema,
  toCredentialSummary,
  type Credential,
  type CredentialSummary,
} from "./contracts.js";

export const CREDENTIAL_VAULT_DIRECTORY = "credential-vault";
const KEY_FILE_NAME = "vault.key";
const MAX_RECORD_BYTES = 65_536;
const MIN_RECORD_BYTES = 29;
const KEY_BYTES = 32;

function readBounded(file: string, limit: number): Buffer {
  const info = lstatSync(file);
  if (info.isSymbolicLink() || !info.isFile() || info.size > limit) {
    throw new Error("File is outside the allowed bounds.");
  }
  return readFileSync(file);
}

/**
 * Host-private encrypted credential records, one owner-only file per item.
 * AES-256-GCM with the key in a separate owner-only file; the item-id hash is the AAD.
 */
export function createCredentialStore(ambleHome: string) {
  const directory = path.join(ambleHome, CREDENTIAL_VAULT_DIRECTORY);
  const keyPath = path.join(directory, KEY_FILE_NAME);
  const digest = (id: string) => createHash("sha256").update(id).digest("hex");
  const fileFor = (id: string) => path.join(directory, digest(id) + ".enc");
  const aad = (hash: string) => Buffer.from("amble-credential-vault:v1:" + hash);

  function key(create: boolean): Buffer {
    if (!existsSync(keyPath) && create) {
      ensurePrivateDirectory(directory);
      const temporary = path.join(directory, ".key-" + randomUUID());
      try {
        writePrivateFileAtomicSync(temporary, randomBytes(KEY_BYTES), { ownerOnlyAcl: true });
        try {
          linkSync(temporary, keyPath);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        }
      } finally {
        rmSync(temporary, { force: true });
      }
    }
    const bytes = readBounded(keyPath, KEY_BYTES);
    if (bytes.length !== KEY_BYTES) throw new Error("Invalid credential vault key.");
    return bytes;
  }

  function decrypt(file: string): Credential | null {
    if (!existsSync(file)) return null;
    const bytes = readBounded(file, MAX_RECORD_BYTES);
    if (bytes.length < MIN_RECORD_BYTES) throw new Error("Credential record is too short.");
    const hash = path.basename(file, ".enc");
    const decipher = createDecipheriv("aes-256-gcm", key(false), bytes.subarray(0, 12));
    decipher.setAAD(aad(hash));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const plain = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    const parsed = CredentialSchema.parse(JSON.parse(plain.toString("utf8")));
    if (digest(parsed.id) !== hash) throw new Error("Credential record binding mismatch.");
    return parsed;
  }

  return {
    /** Validates and writes one encrypted record. */
    save(record: Credential): Credential {
      const parsed = CredentialSchema.parse(record);
      const hash = digest(parsed.id);
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key(true), iv);
      cipher.setAAD(aad(hash));
      const encrypted = Buffer.concat([
        cipher.update(JSON.stringify(parsed), "utf8"),
        cipher.final(),
      ]);
      writePrivateFileAtomicSync(
        fileFor(parsed.id),
        Buffer.concat([iv, cipher.getAuthTag(), encrypted]),
        { ownerOnlyAcl: true },
      );
      return parsed;
    },
    /** Null when nothing is saved or the record is unreadable; a bad record never throws here. */
    read(id: string): Credential | null {
      const parsedId = CredentialIdSchema.safeParse(id);
      if (!parsedId.success) return null;
      try {
        return decrypt(fileFor(parsedId.data));
      } catch {
        return null;
      }
    },
    remove(id: string): void {
      const parsedId = CredentialIdSchema.parse(id);
      rmSync(fileFor(parsedId), { force: true });
    },
    /** Never returns secret fields. Unreadable files are skipped. */
    listSummaries(): CredentialSummary[] {
      if (!existsSync(directory)) return [];
      const out: CredentialSummary[] = [];
      for (const name of readdirSync(directory)) {
        if (!name.endsWith(".enc")) continue;
        try {
          const record = decrypt(path.join(directory, name));
          if (record) out.push(toCredentialSummary(record));
        } catch {
          // Skip unreadable or tampered files.
        }
      }
      return out.sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
    },
  };
}
export type CredentialStore = ReturnType<typeof createCredentialStore>;
