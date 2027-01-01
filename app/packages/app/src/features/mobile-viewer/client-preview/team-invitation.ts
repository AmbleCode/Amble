import { TEAM_VIEWER_V1_EMIT, TEAM_VIEWER_V1_KINDS } from "@getpaseo/protocol/lyre-wire-names";
import { TeamLinkPayloadSchema } from "@getpaseo/protocol/team-access";
import { PreviewOfferSchema } from "@getpaseo/protocol/client-preview";
import { decodeOfferFragmentPayload } from "@getpaseo/protocol/connection-offer";
import { z } from "zod";
import type { ClientPreviewOffer } from "./contracts";

const TEAM_INVITATION_MARKER = "#teaminvite=";

const TeamLinkEnvelopeSchema = z
  .object({
    v: z.literal(1),
    kind: z.enum(TEAM_VIEWER_V1_KINDS),
    code: z.string().min(1).max(128),
    teamId: z.string().min(1).max(128),
    expiresAt: z.number().int().positive(),
    offer: PreviewOfferSchema,
  })
  .strict();

export type TeamLinkEnvelope = z.infer<typeof TeamLinkEnvelopeSchema>;

function encodeBase64UrlUtf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Build a shareable team link. The payload carries the team invite plus the host offer. */
export function teamInvitationLink(invitation: {
  code: string;
  teamId: string;
  expiresAt: number;
  offer: ClientPreviewOffer;
}): string {
  const payload = TeamLinkPayloadSchema.parse({
    v: 1,
    kind: TEAM_VIEWER_V1_EMIT,
    code: invitation.code,
    teamId: invitation.teamId,
    expiresAt: invitation.expiresAt,
  });
  const envelope = TeamLinkEnvelopeSchema.parse({ ...payload, offer: invitation.offer });
  return `amble://preview${TEAM_INVITATION_MARKER}${encodeBase64UrlUtf8(JSON.stringify(envelope))}`;
}

export interface ParsedTeamInvitation {
  code: string;
  teamId: string;
  expiresAt: number;
  offer: ClientPreviewOffer;
}

function invalidInvitation(): Error {
  return new Error("PREVIEW_INVITATION_INVALID");
}

/** True when the input is a team link rather than a single-user app link. */
export function isTeamInvitationLink(input: string): boolean {
  return input.includes(TEAM_INVITATION_MARKER);
}

/** Parse a shared team link back into its invitation code and host offer. */
export function parseTeamInvitation(input: string): ParsedTeamInvitation {
  const value = input.trim();
  if (!value || value.length > 8192) throw invalidInvitation();
  const markerIndex = value.indexOf(TEAM_INVITATION_MARKER);
  if (markerIndex === -1) throw invalidInvitation();
  const encoded = value.slice(markerIndex + TEAM_INVITATION_MARKER.length).trim();
  if (!encoded) throw invalidInvitation();
  try {
    const payload = TeamLinkEnvelopeSchema.parse(decodeOfferFragmentPayload(encoded));
    return {
      code: payload.code,
      teamId: payload.teamId,
      expiresAt: payload.expiresAt,
      offer: payload.offer,
    };
  } catch {
    throw invalidInvitation();
  }
}

/** Short human expiry for the invite sheet, e.g. "Expires in 24 hours · 16 Sep 2026, 18:24". */
export function formatTeamInviteExpiry(expiresAt: number, now: number = Date.now()): string {
  const date = new Date(expiresAt);
  const absolute = Number.isNaN(date.getTime())
    ? "unknown time"
    : date.toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
  const remaining = expiresAt - now;
  if (!Number.isFinite(remaining) || remaining <= 0) return `Expired · ${absolute}`;
  const minutes = Math.round(remaining / 60_000);
  if (minutes < 60)
    return `Expires in ${minutes} ${minutes === 1 ? "minute" : "minutes"} · ${absolute}`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Expires in ${hours} ${hours === 1 ? "hour" : "hours"} · ${absolute}`;
  const days = Math.round(hours / 24);
  return `Expires in ${days} ${days === 1 ? "day" : "days"} · ${absolute}`;
}
