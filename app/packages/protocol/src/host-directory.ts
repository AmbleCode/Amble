import { z } from "zod";
import { AccountHostBindingContextSchema } from "./account-access.js";

const nonce = z.string().regex(/^[a-f0-9]{64}$/);
const publicKey = z.string().regex(/^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/);
const expiry = z
  .string()
  .datetime({ offset: true })
  .refine((value) => Number.isFinite(Date.parse(value)));
// Display-only. Never used for identity, routing or admission; the advertised
// host name is the daemon's sanitized OS hostname.
function hasControlCharacters(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}
const hostname = z
  .string()
  .min(1)
  .max(80)
  .refine((value) => !hasControlCharacters(value));
// Display-only. The daemon maps `os.platform()` to this closed set; an OS that
// maps to none is omitted rather than advertised as a raw string. Never used
// for identity, routing or admission.
export const HostPlatformSchema = z.enum(["macos", "windows", "linux"]);
export type HostPlatform = z.infer<typeof HostPlatformSchema>;
export const HostDirectoryOfferSchema = z
  .object({
    serverId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/),
    daemonPublicKeyB64: publicKey,
    relayEndpoint: z
      .string()
      .min(1)
      .max(300)
      .regex(/^[A-Za-z0-9.[\]:-]+$/),
    relayUseTls: z.boolean(),
    // COMPAT(host directory name): added 2026-09-16, optional so entries
    // published before it still parse. Remove the optional gate when the
    // supported host floor advertises a directory name.
    hostname: hostname.optional(),
    // COMPAT(host directory platform): added 2026-09-17, optional so entries
    // published before it still parse. Display-only and excluded from the offer
    // digest, exactly like `hostname`.
    platform: HostPlatformSchema.optional(),
  })
  .strict();
export const HostDirectoryRegistrationSchema = z
  .object({
    context: AccountHostBindingContextSchema,
    bindingProofHash: nonce,
    offer: HostDirectoryOfferSchema,
  })
  .strict()
  .refine(
    (value) =>
      value.context.hostId === value.offer.serverId &&
      value.context.daemonPublicKeyB64 === value.offer.daemonPublicKeyB64,
  );
/** Trusted local IPC metadata only. Neither deadline grants remote admission. */
export const HostDirectoryLocalContextSchema = z
  .object({
    context: AccountHostBindingContextSchema,
    bindingProofHash: nonce,
    offer: HostDirectoryOfferSchema,
    expiresAt: expiry,
    proofExpiresAt: expiry,
  })
  .strict()
  .refine(
    (value) =>
      value.context.hostId === value.offer.serverId &&
      value.context.daemonPublicKeyB64 === value.offer.daemonPublicKeyB64 &&
      Date.parse(value.expiresAt) <= Date.parse(value.proofExpiresAt),
  );
export const HostDirectoryChallengeSchema = z
  .object({
    challengeId: nonce,
    ephemeralPublicKeyB64: publicKey,
    sealedB64: z
      .string()
      .min(56)
      .max(4160)
      .regex(
        /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/][AQgw]==|[A-Za-z0-9+/]{2}[AEIMQUYcgkosw048]=)?$/,
      ),
    expiresAt: expiry,
  })
  .strict();
/** The encrypted plaintext is checked by the host against its live binding. */
export const HostDirectorySealedPayloadSchema = z
  .object({
    purpose: z.literal("amble.host-directory.register.v1"),
    context: AccountHostBindingContextSchema,
    bindingProofHash: nonce,
    offerDigest: nonce,
    userId: z.string().uuid(),
    sessionId: z.string().uuid(),
    challengeId: nonce,
    expiresAt: expiry,
    response: nonce,
  })
  .strict();
export const HostDirectoryResponseSchema = z
  .object({ challengeId: nonce, response: nonce })
  .strict();
export const HostDirectoryLeaseSchema = z.object({ leaseId: nonce, expiresAt: expiry }).strict();
export const HostDirectoryWithdrawSchema = z.object({ leaseId: nonce }).strict();
export const HostDirectoryEntriesSchema = z
  .object({
    entries: z.array(HostDirectoryLeaseSchema.extend({ offer: HostDirectoryOfferSchema })).max(32),
  })
  .strict()
  .refine(
    (value) =>
      new Set(
        value.entries.map((entry) =>
          JSON.stringify([entry.offer.serverId, entry.offer.daemonPublicKeyB64]),
        ),
      ).size === value.entries.length,
  );

export type HostDirectoryOffer = z.infer<typeof HostDirectoryOfferSchema>;
export type HostDirectoryRegistration = z.infer<typeof HostDirectoryRegistrationSchema>;
export type HostDirectoryLocalContext = z.infer<typeof HostDirectoryLocalContextSchema>;
export type HostDirectoryChallenge = z.infer<typeof HostDirectoryChallengeSchema>;
export type HostDirectoryResponse = z.infer<typeof HostDirectoryResponseSchema>;
export type HostDirectoryLease = z.infer<typeof HostDirectoryLeaseSchema>;
export type HostDirectoryEntries = z.infer<typeof HostDirectoryEntriesSchema>;

/** Read-only client presentation. Lease IDs and proof material stay with Main. */
export const HostDirectoryReadRequestSchema = z
  .object({ action: z.enum(["status", "refresh"]) })
  .strict();
const statusCode = {
  unconfigured: "ACCOUNT_ACCESS_SETUP_REQUIRED",
  "signed-out": "ACCOUNT_AUTH_REQUIRED",
  idle: null,
  loading: null,
  available: null,
  unavailable: "ACCOUNT_ACCESS_UNAVAILABLE",
} as const;
export const HostDirectoryStatusSchema = z
  .object({
    phase: z.enum(["unconfigured", "signed-out", "idle", "loading", "available", "unavailable"]),
    userId: z.string().uuid().nullable(),
    code: z
      .enum([
        "ACCOUNT_AUTH_REQUIRED",
        "ACCOUNT_ACCESS_SETUP_REQUIRED",
        "ACCOUNT_ACCESS_UNAVAILABLE",
      ])
      .nullable(),
    entries: z
      .array(z.object({ offer: HostDirectoryOfferSchema, expiresAt: expiry }).strict())
      .max(32),
  })
  .strict()
  .refine(
    (value) =>
      value.code === statusCode[value.phase] &&
      new Set(
        value.entries.map((entry) =>
          JSON.stringify([entry.offer.serverId, entry.offer.daemonPublicKeyB64]),
        ),
      ).size === value.entries.length &&
      (value.userId !== null || value.entries.length === 0) &&
      (!["unconfigured", "signed-out"].includes(value.phase) ||
        (value.userId === null && value.entries.length === 0)) &&
      (!["idle", "loading", "available"].includes(value.phase) || value.userId !== null),
  );
export type HostDirectoryReadRequest = z.infer<typeof HostDirectoryReadRequestSchema>;
export type HostDirectoryStatus = z.infer<typeof HostDirectoryStatusSchema>;
