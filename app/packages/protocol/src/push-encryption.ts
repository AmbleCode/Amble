// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// Shared/NotificationE2E.swift at 83d70cc2f13fdbb123b24e513790870e8c5609a5 (envelope, authenticated
// fields, freshness window and generic fallback). Modified by Amble: AES-256-GCM, which every
// platform Amble ships has built in; one key and one direction, so no key derivation; no
// compression; the whole notification, routing ids included, is inside the ciphertext.
import { z } from "zod";

/** The key a phone made for one computer. Sent over the connection to that computer only. */
export const PushEncryptionSchema = z.object({
  keyId: z.string().regex(/^[0-9a-f]{32}$/),
  /** 32 random bytes, base64url without padding. */
  key: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

export const SealedPushSchema = z.object({
  v: z.literal(1),
  kid: z.string().regex(/^[0-9a-f]{32}$/),
  /** Seconds since 1970. */
  iat: z.number().int().positive(),
  /** 12-byte nonce, base64url. */
  n: z.string().regex(/^[A-Za-z0-9_-]{16}$/),
  /** Ciphertext followed by the 16-byte tag, base64url. */
  ct: z.string().regex(/^[A-Za-z0-9_-]+$/),
});

export const SealedPushContentSchema = z.object({
  title: z.string(),
  body: z.string(),
  data: z.record(z.string(), z.unknown()),
  categoryId: z.string().optional(),
  /** The chat or Bot the notification is from, for the "Chat names" preview level. */
  name: z.string().optional(),
  /** The body was cut short, so it does not show all of what an approval would allow. */
  cut: z.boolean().optional(),
});

export type PushEncryption = z.infer<typeof PushEncryptionSchema>;
export type SealedPush = z.infer<typeof SealedPushSchema>;
export type SealedPushContent = z.infer<typeof SealedPushContentSchema>;

/** Where the envelope sits in a push's data. */
export const SEALED_PUSH_DATA_KEY = "ambleSealed";
/** What Expo, Apple and Google see in place of the notification. */
export const SEALED_PUSH_OUTER_TITLE = "Amble";
export const SEALED_PUSH_OUTER_BODY = "Open Amble to see this notification.";
export const SEALED_PUSH_MAX_AGE_SECONDS = 24 * 60 * 60;
export const SEALED_PUSH_MAX_SKEW_SECONDS = 60 * 60;

/** Binds the fields that travel in the clear to the ciphertext. */
export function sealedPushAad(kid: string, iat: number): string {
  return `amble-push/1\nkid=${kid}\niat=${iat}`;
}
