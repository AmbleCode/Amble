import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import path from "node:path";
import { z } from "zod";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";
import type { CloudCheckpointHostOptions } from "./host-port.js";
import type { ProjectSyncGrantPort } from "./project-sync.js";
import type { SyncConsent } from "./sync-consent.js";
import { CHECKPOINT_CODES, CloudCheckpointError, fail, validId } from "./validation.js";

const GrantCredentialSchema = z
  .object({
    token: z.string().regex(/^[A-Za-z0-9_-]{32,256}$/u),
    grantId: z.string().refine(validId),
    expiresAt: z.string().datetime({ offset: true }),
    renewAfter: z.string().datetime({ offset: true }),
  })
  .strict();
export type SyncGrantCredential = z.infer<typeof GrantCredentialSchema>;

export interface SyncGrantCredentialStore {
  read(consentId: string): SyncGrantCredential | null;
  /** Replaces atomically; a renewal rotates the credential and the old one stops working. */
  write(consentId: string, credential: SyncGrantCredential): void;
  remove(consentId: string): void;
}

/**
 * Host-private encrypted storage for control-issued automatic sync credentials. The key and
 * ciphertext are separate owner-only files. Never logged, never sent to the app.
 */
export function createFileSyncGrantCredentialStore(directory: string): SyncGrantCredentialStore {
  if (!path.isAbsolute(directory)) fail(CHECKPOINT_CODES.INVALID);
  const keyPath = path.join(directory, "grants.key");
  const fileFor = (consentId: string) => {
    if (!validId(consentId)) fail(CHECKPOINT_CODES.INVALID);
    return path.join(directory, `${consentId}.grant`);
  };
  const aad = (consentId: string) => Buffer.from(`amble-cloud-sync-grant:v1:${consentId}`);
  const readBounded = (file: string, limit: number) => {
    if (lstatSync(file).isSymbolicLink() || statSync(file).size > limit) throw new Error();
    return readFileSync(file);
  };
  const key = (create: boolean): Buffer => {
    if (!existsSync(keyPath) && create) {
      mkdirSync(directory, { recursive: true, mode: 0o700 });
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
  };
  return {
    read(consentId) {
      const file = fileFor(consentId);
      try {
        if (!existsSync(file)) return null;
        const bytes = readBounded(file, 8192);
        if (bytes.length < 29) throw new Error();
        const decipher = createDecipheriv("aes-256-gcm", key(false), bytes.subarray(0, 12));
        decipher.setAAD(aad(consentId));
        decipher.setAuthTag(bytes.subarray(12, 28));
        const plaintext = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
        return GrantCredentialSchema.parse(JSON.parse(plaintext.toString("utf8")));
      } catch {
        fail(CHECKPOINT_CODES.UNAVAILABLE);
      }
    },
    write(consentId, credential) {
      const file = fileFor(consentId);
      try {
        const parsed = GrantCredentialSchema.parse(credential);
        if (existsSync(file) && lstatSync(file).isSymbolicLink()) throw new Error();
        const iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", key(true), iv);
        cipher.setAAD(aad(consentId));
        const encrypted = Buffer.concat([
          cipher.update(JSON.stringify(parsed), "utf8"),
          cipher.final(),
        ]);
        writePrivateFileAtomicSync(file, Buffer.concat([iv, cipher.getAuthTag(), encrypted]), {
          ownerOnlyAcl: true,
        });
      } catch {
        fail(CHECKPOINT_CODES.UNAVAILABLE);
      }
    },
    remove(consentId) {
      try {
        rmSync(fileFor(consentId), { force: true });
      } catch {
        fail(CHECKPOINT_CODES.UNAVAILABLE);
      }
    },
  };
}

export interface ControlSyncGrantPortOptions {
  /** Same fixed HTTPS control origin as the ten-minute ticket path. */
  endpoint: string;
  credentials: SyncGrantCredentialStore;
  /** The existing configured resolver; the grant token uses the same verify/put/get/latest routes. */
  resolveBinding: CloudCheckpointHostOptions["resolveBinding"];
  fetch?: typeof globalThis.fetch;
  now?(): number;
}

/** Durable grants issued by cloud-control (`lsg_` credentials) for persisted owner consent. */
export function createControlSyncGrantPort(
  options: ControlSyncGrantPortOptions,
): ProjectSyncGrantPort {
  const origin = new URL(options.endpoint);
  if (origin.protocol !== "https:" || origin.pathname !== "/") fail(CHECKPOINT_CODES.INVALID);
  const fetcher = options.fetch ?? globalThis.fetch;
  const now = () => options.now?.() ?? Date.now();
  return {
    adopt(consent, credential) {
      options.credentials.write(consent.consentId, credential);
    },
    async release(consent) {
      let credential: SyncGrantCredential | null = null;
      try {
        credential = options.credentials.read(consent.consentId);
      } catch {
        /* An unreadable credential cannot be presented; still remove it below. */
      }
      try {
        if (credential) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 15_000);
          timer.unref?.();
          try {
            // Idempotent self-revoke; needs no account session and sends no body.
            await fetcher(new URL("/v1/cloud-checkpoint-bindings/revoke", origin).href, {
              method: "POST",
              headers: { authorization: `Bearer ${credential.token}`, accept: "application/json" },
              redirect: "error",
              credentials: "omit",
              cache: "no-store",
              signal: controller.signal,
            });
          } finally {
            clearTimeout(timer);
          }
        }
      } catch {
        /* Stop using the grant even when the revoke cannot be delivered; it expires at 30 days. */
      } finally {
        options.credentials.remove(consent.consentId);
      }
    },
    async resolve(consent: SyncConsent) {
      const credential = options.credentials.read(consent.consentId);
      if (!credential || Date.parse(credential.expiresAt) <= now()) return null;
      try {
        const binding = await options.resolveBinding({
          actorPrincipalId: consent.accountPrincipalId,
          localWorkspaceId: consent.workspaceId,
          localProjectId: consent.projectId,
          cloudComputerId: consent.cloudComputerId,
          bindingToken: credential.token,
        });
        if (binding.automaticSync?.grantId !== credential.grantId) {
          options.credentials.remove(consent.consentId);
          return null;
        }
        return {
          scope: binding.scope,
          transport: binding.transport,
          authorize: (operation) => binding.authorize(operation),
        };
      } catch (error) {
        // 403: no authority. Stop and discard the credential; the owner must renew consent.
        if (error instanceof CloudCheckpointError && error.code === CHECKPOINT_CODES.DENIED) {
          options.credentials.remove(consent.consentId);
          return null;
        }
        throw error;
      }
    },
  };
}
