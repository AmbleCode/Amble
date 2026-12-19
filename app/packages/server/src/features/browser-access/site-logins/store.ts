import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import {
  existsSync,
  linkSync,
  lstatSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  ensurePrivateDirectory,
  writePrivateFileAtomicSync,
} from "../../../server/private-files.js";
import { normalizeTotpInput } from "./totp.js";

const LoginSchema = z.object({
  origin: z.string().min(1).max(512),
  username: z.string().min(1).max(512),
  password: z.string().min(1).max(4096),
  /** Canonical `otpauth://totp/...` value, encrypted with the login. */
  totpSecret: z.string().min(1).max(512).optional(),
  savedAt: z.string().datetime(),
});
export type SavedLogin = z.infer<typeof LoginSchema>;
export type SavedLoginSummary = Pick<SavedLogin, "origin" | "username" | "savedAt"> & {
  hasTotp: boolean;
};

/**
 * Host-local encrypted site logins, one owner-only file per origin. Same scheme as the service
 * connection store: AES-256-GCM, key in a separate owner-only file, origin bound as AAD.
 */
export function createSiteLoginStore(ambleHome: string) {
  const directory = path.join(ambleHome, "site-logins");
  const keyPath = path.join(directory, "logins.key");
  const digest = (origin: string) => createHash("sha256").update(origin).digest("hex");
  const fileFor = (origin: string) => path.join(directory, `${digest(origin)}.enc`);
  // Bound to the file's hash so records can be listed without knowing the origin first.
  const aad = (hash: string) => Buffer.from(`amble-site-login:v1:${hash}`);

  function readBounded(file: string, limit: number): Buffer {
    if (lstatSync(file).isSymbolicLink() || statSync(file).size > limit) throw new Error("bounds");
    return readFileSync(file);
  }
  function key(create: boolean): Buffer {
    if (!existsSync(keyPath) && create) {
      ensurePrivateDirectory(directory);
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
    if (bytes.length !== 32) throw new Error("key");
    return bytes;
  }
  function decrypt(file: string): SavedLogin | null {
    if (!existsSync(file)) return null;
    const bytes = readBounded(file, 16384);
    if (bytes.length < 29) throw new Error("short");
    const decipher = createDecipheriv("aes-256-gcm", key(false), bytes.subarray(0, 12));
    decipher.setAAD(aad(path.basename(file, ".enc")));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const plain = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    const parsed = LoginSchema.parse(JSON.parse(plain.toString("utf8")));
    if (digest(parsed.origin) !== path.basename(file, ".enc")) throw new Error("origin");
    return parsed;
  }

  return {
    /** Null when nothing is saved or the record is unreadable; a bad record never throws to callers. */
    read(origin: string): SavedLogin | null {
      try {
        return decrypt(fileFor(origin));
      } catch {
        return null;
      }
    },
    write(
      origin: string,
      login: { username: string; password: string; totpSecret?: string },
      now = new Date(),
    ): void {
      let existing: SavedLogin | null = null;
      try {
        existing = decrypt(fileFor(origin));
      } catch {
        existing = null;
      }
      // A new sign-in can update the password without losing an existing authenticator key.
      const requested = login.totpSecret === undefined ? existing?.totpSecret : login.totpSecret;
      const totpSecret = requested ? normalizeTotpInput(requested) : undefined;
      if (requested && !totpSecret) throw new Error("totp");
      const record = LoginSchema.parse({
        origin,
        username: login.username,
        password: login.password,
        ...(totpSecret ? { totpSecret } : {}),
        savedAt: now.toISOString(),
      });
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key(true), iv);
      cipher.setAAD(aad(digest(origin)));
      const encrypted = Buffer.concat([
        cipher.update(JSON.stringify(record), "utf8"),
        cipher.final(),
      ]);
      writePrivateFileAtomicSync(
        fileFor(origin),
        Buffer.concat([iv, cipher.getAuthTag(), encrypted]),
        {
          ownerOnlyAcl: true,
        },
      );
    },
    remove(origin: string): void {
      rmSync(fileFor(origin), { force: true });
    },
    /** Never returns passwords. */
    list(): SavedLoginSummary[] {
      if (!existsSync(directory)) return [];
      const out: SavedLoginSummary[] = [];
      for (const name of readdirSync(directory)) {
        if (!name.endsWith(".enc")) continue;
        try {
          const login = decrypt(path.join(directory, name));
          if (login)
            out.push({
              origin: login.origin,
              username: login.username,
              savedAt: login.savedAt,
              hasTotp: Boolean(login.totpSecret),
            });
        } catch {
          // skip unreadable
        }
      }
      return out;
    },
  };
}
export type SiteLoginStore = ReturnType<typeof createSiteLoginStore>;
