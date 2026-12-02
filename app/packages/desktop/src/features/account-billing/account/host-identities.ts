import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { SupabaseAuthClient } from "../../../integrations/supabase/index.js";
import {
  AccountStorageError,
  createEncryptedAccountRecordStorage,
  type AccountEncryption,
  type AccountSavedSession,
} from "./storage.js";

const uuid = z.string().regex(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i);
const schema = z
  .object({
    version: z.literal(1),
    projectUrl: z.string().regex(/^https:\/\/[a-z0-9]{20}\.supabase\.co$/),
    bindings: z.array(z.object({ userId: uuid, hostId: uuid }).strict()).max(64),
    candidates: z.array(uuid).max(64),
  })
  .strict();

export type AccountHostIdentities = z.infer<typeof schema>;
export interface AccountHostIdentityStorage {
  read(): Promise<AccountHostIdentities | null>;
  write(value: AccountHostIdentities): Promise<void>;
}

function parse(value: unknown): AccountHostIdentities {
  const result = schema.safeParse(value);
  if (!result.success) throw new AccountStorageError();
  const record = result.data;
  const hosts = [...record.candidates, ...record.bindings.map((entry) => entry.hostId)];
  const users = record.bindings.map((entry) => entry.userId.toLowerCase());
  if (
    hosts.length > 64 ||
    new Set(hosts.map((id) => id.toLowerCase())).size !== hosts.length ||
    new Set(users).size !== users.length
  )
    throw new AccountStorageError();
  return record;
}

/** Separate from the strict legacy session schema so an older release can still read it. */
export function createAccountHostIdentityStorage(
  directory: string,
  encryption: AccountEncryption,
  options: { projectUrl: string; platform?: NodeJS.Platform },
): AccountHostIdentityStorage {
  return createEncryptedAccountRecordStorage(directory, encryption, options, {
    name: "account-host-identities",
    parse,
  });
}

/** Called only after Auth verifies /user, inside the controller's serialized operation. */
export async function resolveAccountHostId(input: {
  storage: AccountHostIdentityStorage;
  client: SupabaseAuthClient;
  saved: AccountSavedSession;
  userId: string;
  accessToken: string;
  signal: AbortSignal;
  current(): boolean;
}): Promise<string | null> {
  const { storage, client, saved, signal, current } = input;
  const existing = await storage.read();
  if (!current()) return null;
  const record = parse(
    existing ?? {
      version: 1,
      projectUrl: client.projectUrl,
      bindings: [],
      candidates: [],
    },
  );
  if (record.projectUrl !== client.projectUrl || saved.projectUrl !== client.projectUrl)
    throw new AccountStorageError();
  const userId = input.userId.toLowerCase();
  const legacyId = saved.hostId.toLowerCase();
  record.bindings = record.bindings.map((entry) => ({
    userId: entry.userId.toLowerCase(),
    hostId: entry.hostId.toLowerCase(),
  }));
  record.candidates = record.candidates.map((id) => id.toLowerCase());
  // Preserve every locally encountered legacy identity, including an old binary's changes.
  if (
    !record.bindings.some((entry) => entry.hostId === legacyId) &&
    !record.candidates.includes(legacyId)
  )
    record.candidates.push(legacyId);
  const binding = record.bindings.find((entry) => entry.userId === userId);
  const candidates = [...(binding ? [binding.hostId] : []), ...record.candidates];
  parse(record);
  const ownership = candidates.length
    ? await client.hostOwnership(candidates, input.accessToken, signal)
    : [];
  if (!current()) return null;
  // Prefer the known association, then an owned local migration candidate. A foreign
  // UUID is never reassigned, and a capacity refusal never enters this decision.
  const hostId =
    candidates.find(
      (id) => ownership.find((entry) => entry.hostId === id)?.ownership === "owned",
    ) ??
    candidates.find(
      (id) => ownership.find((entry) => entry.hostId === id)?.ownership === "unclaimed",
    ) ??
    randomUUID();
  if (binding && binding.hostId !== hostId) record.candidates.push(binding.hostId);
  record.bindings = record.bindings.filter((entry) => entry.userId !== userId);
  record.bindings.push({ userId, hostId });
  record.candidates = record.candidates.filter((id) => id !== hostId);
  // Commit the map first. If writing the legacy session then fails, a restart can
  // reconcile both files without losing any previous account's subscription host.
  await storage.write(parse(record));
  return current() ? hostId : null;
}
