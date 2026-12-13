// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// NotificationE2E.evaluate and the approval rule in ConduitNotificationService/NotificationService.swift
// at 83d70cc2f13fdbb123b24e513790870e8c5609a5. Modified by Amble: written in TypeScript on
// @noble/ciphers for the app's own check on tap; the freshness window stays with the code that
// shows a push, since an old notification may still be tapped.
import { gcm } from "@noble/ciphers/aes.js";
import { toByteArray } from "base64-js";
import {
  AGENT_PERMISSION_APPROVE_ACTION_ID,
  AGENT_PERMISSION_DENY_ACTION_ID,
} from "@getpaseo/protocol/agent-attention-notification";
import {
  SEALED_PUSH_DATA_KEY,
  SealedPushContentSchema,
  SealedPushSchema,
  sealedPushAad,
  type SealedPushContent,
} from "@getpaseo/protocol/push-encryption";
import type { PushKeyRing } from "./ring";

function fromBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  return toByteArray(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
}

/** The content of a sealed push, or null when nothing on this phone vouches for it. */
export function openSealedPush(sealed: unknown, ring: PushKeyRing): SealedPushContent | null {
  const envelope = SealedPushSchema.safeParse(sealed);
  if (!envelope.success) return null;
  const { kid, iat, n, ct } = envelope.data;
  const entry = Object.entries(ring.keys).find(([, key]) => key.keyId === kid);
  if (!entry) return null;
  const [serverId, { key }] = entry;
  try {
    const aad = new TextEncoder().encode(sealedPushAad(kid, iat));
    const opened = gcm(fromBase64Url(key), fromBase64Url(n), aad).decrypt(fromBase64Url(ct));
    const content = SealedPushContentSchema.safeParse(JSON.parse(new TextDecoder().decode(opened)));
    // A computer's key speaks for that computer only.
    if (!content.success || content.data.data.serverId !== serverId) return null;
    return content.data;
  } catch {
    return null;
  }
}

export interface PushTapInput {
  data: Record<string, unknown> | null | undefined;
  actionIdentifier: string;
}

function isAnswer(actionIdentifier: string): boolean {
  return (
    actionIdentifier === AGENT_PERMISSION_APPROVE_ACTION_ID ||
    actionIdentifier === AGENT_PERMISSION_DENY_ACTION_ID
  );
}

/**
 * What a tapped notification may do. A sealed push routes and answers only after it opens here;
 * with encryption on, a push that is not sealed can be opened but never answers a request.
 */
export function resolveSealedPushTap(input: PushTapInput, ring: PushKeyRing): PushTapInput {
  const sealed = input.data?.[SEALED_PUSH_DATA_KEY];
  if (sealed === undefined) {
    // Without an action, the tap only opens the chat.
    return ring.enabled && isAnswer(input.actionIdentifier)
      ? { data: input.data, actionIdentifier: "" }
      : input;
  }
  const content = openSealedPush(sealed, ring);
  if (!content) return { data: {}, actionIdentifier: "" };
  // Approve only what the lock screen showed in full.
  const refused =
    input.actionIdentifier === AGENT_PERMISSION_APPROVE_ACTION_ID &&
    (ring.preview !== "full" || content.cut === true);
  return { data: content.data, actionIdentifier: refused ? "" : input.actionIdentifier };
}
