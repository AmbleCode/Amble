import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { writeFileAtomic } from "../../../server/atomic-file.js";
import { CHECKPOINT_CODES, fail, validId } from "./validation.js";

const id = z.string().refine(validId);
const SyncConsentSchema = z
  .object({
    consentId: id,
    /** Control-issued transfer account captured from the live binding at consent time. */
    accountPrincipalId: id,
    sourceHostId: id,
    cloudComputerId: id,
    projectId: id,
    workspaceId: id,
    createdAt: z.string().datetime({ offset: true }),
    /** Departure the next return must parent; null until the first acknowledged upload. */
    departureRevision: z
      .string()
      .regex(/^[a-f0-9]{64}$/u)
      .nullable(),
    /** Cloud return already applied here; the next upload parents it and it is not reapplied. */
    returnRevision: z
      .string()
      .regex(/^[a-f0-9]{64}$/u)
      .nullable(),
    /** Previously synced paths, so deletions are sent as explicit absences. */
    syncedPaths: z.array(z.string()).max(1000),
  })
  .strict();
const SyncConsentFileSchema = z
  .object({ version: z.literal(1), consents: z.array(SyncConsentSchema).max(500) })
  .strict();

export type SyncConsent = z.infer<typeof SyncConsentSchema>;
export type SyncConsentRevocation =
  | "switch_off"
  | "web_access_off"
  | "account_changed"
  | "cloud_computer_changed"
  | "project_removed"
  | "project_disabled";

export interface SyncConsentStore {
  list(): Promise<readonly SyncConsent[]>;
  /** Idempotent for the same project/source/cloud computer; replaces consent for another computer. */
  grant(input: {
    accountPrincipalId: string;
    sourceHostId: string;
    cloudComputerId: string;
    projectId: string;
    workspaceId: string;
    now: number;
  }): Promise<SyncConsent>;
  /** Advances the departure/synced set only for the exact live consent. */
  record(
    consentId: string,
    progress: {
      departureRevision?: string | null;
      returnRevision?: string | null;
      syncedPaths?: readonly string[];
    },
  ): Promise<SyncConsent | null>;
  revoke(
    match: (consent: SyncConsent) => boolean,
    reason: SyncConsentRevocation,
  ): Promise<readonly SyncConsent[]>;
}

/**
 * Durable, host-private owner consent. It is not a transfer grant: uploads still need the
 * control-issued scope and the live Web Access, project and filesystem gateway checks.
 * An unreadable file is unavailable, never an empty consent set to overwrite.
 */
export function createFileSyncConsentStore(options: {
  directory: string;
  onRevoke?(consents: readonly SyncConsent[], reason: SyncConsentRevocation): void;
}): SyncConsentStore {
  if (!path.isAbsolute(options.directory)) fail(CHECKPOINT_CODES.INVALID);
  const file = path.join(options.directory, "consents.json");
  let queue: Promise<unknown> = Promise.resolve();
  const serialize = <T>(body: () => Promise<T>): Promise<T> => {
    const next = queue.catch(() => undefined).then(body);
    queue = next;
    return next;
  };
  const load = async (): Promise<SyncConsent[]> => {
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      fail(CHECKPOINT_CODES.UNAVAILABLE);
    }
    try {
      return SyncConsentFileSchema.parse(JSON.parse(text)).consents;
    } catch {
      fail(CHECKPOINT_CODES.UNAVAILABLE);
    }
  };
  const save = async (consents: SyncConsent[]) => {
    await mkdir(options.directory, { recursive: true, mode: 0o700 });
    await writeFileAtomic(
      file,
      JSON.stringify(SyncConsentFileSchema.parse({ version: 1, consents }), null, 2),
    );
  };
  return {
    list: () => serialize(load),
    grant: (input) =>
      serialize(async () => {
        const consents = await load();
        const existing = consents.find(
          (consent) =>
            consent.projectId === input.projectId &&
            consent.workspaceId === input.workspaceId &&
            consent.sourceHostId === input.sourceHostId &&
            consent.cloudComputerId === input.cloudComputerId &&
            consent.accountPrincipalId === input.accountPrincipalId,
        );
        if (existing) return existing;
        // One cloud computer per project: a different computer or account replaces it.
        const replaced = consents.filter(
          (consent) =>
            consent.workspaceId === input.workspaceId &&
            consent.sourceHostId === input.sourceHostId,
        );
        const consent = SyncConsentSchema.parse({
          consentId: randomUUID(),
          accountPrincipalId: input.accountPrincipalId,
          sourceHostId: input.sourceHostId,
          cloudComputerId: input.cloudComputerId,
          projectId: input.projectId,
          workspaceId: input.workspaceId,
          createdAt: new Date(input.now).toISOString(),
          departureRevision: null,
          returnRevision: null,
          syncedPaths: [],
        });
        await save([...consents.filter((entry) => !replaced.includes(entry)), consent]);
        if (replaced.length) options.onRevoke?.(replaced, "cloud_computer_changed");
        return consent;
      }),
    record: (consentId, progress) =>
      serialize(async () => {
        const consents = await load();
        const index = consents.findIndex((consent) => consent.consentId === consentId);
        if (index < 0) return null;
        const previous = consents[index]!;
        const next = SyncConsentSchema.parse({
          ...previous,
          ...(progress.departureRevision !== undefined
            ? { departureRevision: progress.departureRevision }
            : {}),
          ...(progress.returnRevision !== undefined
            ? { returnRevision: progress.returnRevision }
            : {}),
          ...(progress.syncedPaths ? { syncedPaths: [...progress.syncedPaths] } : {}),
        });
        consents[index] = next;
        await save(consents);
        return next;
      }),
    revoke: (match, reason) =>
      serialize(async () => {
        const consents = await load();
        const revoked = consents.filter(match);
        if (!revoked.length) return [];
        await save(consents.filter((consent) => !revoked.includes(consent)));
        options.onRevoke?.(revoked, reason);
        return revoked;
      }),
  };
}
