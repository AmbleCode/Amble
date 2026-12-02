import { z } from "zod";
import {
  AccountStorageError,
  createEncryptedAccountRecordStorage,
  type AccountEncryption,
} from "./storage.js";

const schema = z
  .object({
    projectUrl: z.string().regex(/^https:\/\/[a-z0-9]{20}\.supabase\.co$/),
    userId: z.string().uuid(),
    provider: z.enum(["apple", "google", "github", "email"]),
  })
  .strict();

export type AccountSignInMethod = z.infer<typeof schema>;
export interface AccountSignInMethodStorage {
  read(): Promise<AccountSignInMethod | null>;
  write(value: AccountSignInMethod): Promise<void>;
  remove(): Promise<void>;
}

/** Separate from the strict session schema so an older release can still read it. */
export function createAccountSignInMethodStorage(
  directory: string,
  encryption: AccountEncryption,
  options: { projectUrl: string; platform?: NodeJS.Platform },
): AccountSignInMethodStorage {
  return createEncryptedAccountRecordStorage(directory, encryption, options, {
    name: "account-sign-in-method",
    parse(value) {
      const result = schema.safeParse(value);
      if (!result.success) throw new AccountStorageError();
      return result.data;
    },
  });
}

/**
 * Records the method of a sign-in made now, or recalls the one recorded for this account.
 * Display only: a failure here never affects the session.
 */
export async function resolveSignInMethod(
  storage: AccountSignInMethodStorage | undefined,
  account: { projectUrl: string; userId: string },
  chosen: AccountSignInMethod["provider"] | null,
): Promise<AccountSignInMethod["provider"] | null> {
  if (!storage) return chosen;
  if (chosen) {
    await storage.write({ ...account, provider: chosen }).catch(() => {});
    return chosen;
  }
  const saved = await storage.read().catch(() => null);
  return saved?.userId === account.userId ? saved.provider : null;
}
