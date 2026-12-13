// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// the envelope that Shared/NotificationE2E.swift opens, at 83d70cc2f13fdbb123b24e513790870e8c5609a5.
// Modified by Amble: written in TypeScript on node:crypto (AES-256-GCM); oversized content is
// reduced rather than compressed. See @getpaseo/protocol/push-encryption.
import { createCipheriv, randomBytes } from "node:crypto";
import {
  sealedPushAad,
  type PushEncryption,
  type SealedPush,
  type SealedPushContent,
} from "@getpaseo/protocol/push-encryption";
import type { PushPayload } from "./push-service.js";

/** Expo refuses a message over 4096 bytes; this leaves room for the rest of it. */
const MAX_CONTENT_BYTES = 2_400;
/** The length the notification builder cuts previews at. */
const BUILDER_PREVIEW_LIMIT = 220;
const ROUTING_KEYS = new Set([
  "serverId",
  "workspaceId",
  "agentId",
  "terminalId",
  "reason",
  "kind",
  "pluginId",
  "notificationId",
  "permissionRequestId",
  "allowActionId",
  "denyActionId",
]);

function contentOf(payload: PushPayload): SealedPushContent {
  const cut = payload.body.length >= BUILDER_PREVIEW_LIMIT && payload.body.endsWith("...");
  return {
    title: payload.title,
    body: payload.body,
    data: payload.data ?? {},
    ...(payload.categoryId ? { categoryId: payload.categoryId } : {}),
    ...(payload.name ? { name: payload.name } : {}),
    ...(cut ? { cut: true } : {}),
  };
}

function fits(content: SealedPushContent): boolean {
  return Buffer.byteLength(JSON.stringify(content), "utf8") <= MAX_CONTENT_BYTES;
}

/** Keeps where to open it and, as far as they fit, the words. */
function fitted(content: SealedPushContent): SealedPushContent {
  if (fits(content)) return content;
  const data = Object.fromEntries(
    Object.entries(content.data).filter(([key]) => ROUTING_KEYS.has(key)),
  );
  const trimmed = { ...content, data };
  if (fits(trimmed)) return trimmed;
  const short = {
    ...trimmed,
    title: trimmed.title.slice(0, 80),
    body: trimmed.body.slice(0, 160),
    ...(trimmed.name ? { name: trimmed.name.slice(0, 80) } : {}),
    cut: true,
  };
  if (!fits(short)) throw new Error("Notification is too large to seal");
  return short;
}

export function sealPush(
  payload: PushPayload,
  encryption: PushEncryption,
  now: () => number = Date.now,
): SealedPush {
  const iat = Math.floor(now() / 1000);
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(encryption.key, "base64url"), nonce);
  cipher.setAAD(Buffer.from(sealedPushAad(encryption.keyId, iat), "utf8"));
  const sealed = Buffer.concat([
    cipher.update(JSON.stringify(fitted(contentOf(payload))), "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return {
    v: 1,
    kid: encryption.keyId,
    iat,
    n: nonce.toString("base64url"),
    ct: sealed.toString("base64url"),
  };
}
