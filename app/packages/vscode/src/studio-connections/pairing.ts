/**
 * Explicit owner-pairing enrollment.
 *
 * A credential here exists for exactly one reason: a person pasted an invitation
 * or an owner LAN pin into this extension, in this session. Nothing is read from
 * a browser profile, a browser record, an environment file, another application's
 * store or a previous session. There is no migration path and no ambient import.
 *
 * The protocol parsers are the existing ones: `parseOwnerInvitation` for a
 * relay invitation or its JSON, and the owner-LAN union for a LAN enrollment.
 * The enrollment exchange itself is the existing one: `lyre.owner.enroll` inside
 * a pinned encrypted channel, answered with the owner's credential and its
 * granted permissions. The host's approval screen remains the authority.
 */
import { isWireName, OWNER_LAN_ENROLLMENT_KINDS } from "@getpaseo/protocol/lyre-wire-names";
import {
  OwnerEnrollmentInvitationSchema,
  type OwnerEnrollmentInvitation,
} from "@getpaseo/protocol/owner-lan";
import { OwnerInvitationSchema, type OwnerInvitation } from "@getpaseo/protocol/remote-access";
import { parseOwnerInvitation } from "@getpaseo/protocol/connection-offer";
import { RemotePermissionsSchema } from "@getpaseo/protocol/remote-access";
import { studioConnectionError } from "./errors";
import {
  parseCredential,
  parseLabel,
  parseOwnerOffer,
  type SavedStudioRoute,
  type SavePairedHostInput,
  type StudioOwnerOffer,
} from "./records";

/** The two shapes a person can paste. Both are parsed by the protocol. */
export type PastedPairingInput =
  | { readonly source: "relayInvitation"; readonly text: string }
  | { readonly source: "lanInvitation"; readonly text: string };

/**
 * What a pasted invitation yields before any network exchange.
 *
 * `code` is the pairing code the person pasted. It is short-lived and single-use;
 * it is never stored, never logged and never sent anywhere except the one
 * enrollment frame on the pinned channel the person just chose.
 */
export interface ParsedPairingInvitation {
  readonly kind: "relay" | "lan";
  readonly offer: StudioOwnerOffer;
  readonly permissions: readonly string[];
  readonly code: string;
  readonly label: string;
}

function invalid(): never {
  throw studioConnectionError("AMBLE_STUDIO_CONNECTION_INVALID_INPUT", { operation: "save" });
}

/**
 * Parses what a person pasted. Only a relay invitation URL/JSON and an owner LAN
 * enrollment JSON are accepted; anything else is refused without a network call.
 */
export function parsePastedPairing(input: PastedPairingInput): ParsedPairingInvitation {
  const text = typeof input.text === "string" ? input.text.trim() : "";
  if (!text || text.length > 8192) invalid();
  const trimmed = text.startsWith("{") ? text : undefined;

  if (input.source === "relayInvitation") {
    let invitation: OwnerInvitation;
    try {
      // Handles the `#offer=` pairing URL and the raw JSON, through the
      // protocol's own parser.
      invitation = trimmed
        ? OwnerInvitationSchema.parse(JSON.parse(trimmed))
        : parseOwnerInvitation(text);
    } catch {
      invalid();
    }
    return {
      kind: "relay",
      offer: parseOwnerOffer(invitation.offer),
      permissions: readGranted(invitation.permissions),
      code: invitation.code,
      label: `Paired ${invitation.offer.serverId}`,
    };
  }

  if (input.source === "lanInvitation") {
    let invitation: OwnerEnrollmentInvitation;
    try {
      invitation = OwnerEnrollmentInvitationSchema.parse(
        trimmed ? JSON.parse(trimmed) : JSON.parse(text),
      );
    } catch {
      invalid();
    }
    if (!isWireName(OWNER_LAN_ENROLLMENT_KINDS, invitation.kind)) invalid();
    return {
      kind: "lan",
      offer: parseOwnerOffer(invitation.offer),
      permissions: readGranted(invitation.permissions),
      code: invitation.code,
      label: `Paired ${invitation.offer.serverId}`,
    };
  }
  invalid();
}

function readGranted(permissions: readonly string[]): readonly string[] {
  if (!Array.isArray(permissions) || !permissions.length) invalid();
  // An unknown member means the host is newer than this client. It is tolerated
  // and kept, but it is never treated as authority by `granted`.
  for (const permission of permissions) {
    if (typeof permission !== "string" || !/^[a-z][a-z0-9]*\.[a-z][a-z0-9]*$/.test(permission)) {
      throw studioConnectionError("AMBLE_STUDIO_CONNECTION_INVALID_INPUT", { operation: "save" });
    }
  }
  return [...permissions];
}

/**
 * Builds the record to save once the host has answered enrollment.
 *
 * The credential is the one the host returned in its enrollment reply. The
 * pairing code is not part of the record and is not retained.
 */
export function pairedHostFromEnrollment(input: {
  invitation: ParsedPairingInvitation;
  label?: string;
  /** The credential the host returned for this device. */
  credential: unknown;
  /** The permissions the host actually granted, which may be narrower. */
  grantedPermissions?: readonly string[];
  pairedAt?: number;
  id?: string;
}): SavePairedHostInput {
  const credential = parseCredential(input.credential);
  const permissions = input.grantedPermissions
    ? readGranted(input.grantedPermissions)
    : input.invitation.permissions;
  return {
    ...(input.id ? { id: input.id } : {}),
    label: parseLabel(input.label ?? input.invitation.label),
    offer: input.invitation.offer,
    credential,
    permissions,
    ...(input.pairedAt === undefined ? {} : { pairedAt: input.pairedAt }),
  };
}

/**
 * Reads the host's enrollment reply.
 *
 * The reply is exactly what `RemoteAccess.enroll` returns:
 * `{ principalId, label, permissions, credential }`, plus `developer` when the
 * invitation was project-scoped. The scope is validated with the protocol's own
 * `RemotePermissionsSchema`, so a reply cannot widen the grant beyond the
 * permission tuple, and `credential` must satisfy the same bounds the owner's
 * management requests use. Anything else is not a reply and yields `null`, so a
 * malformed frame never becomes a saved record.
 */
/** Decodes a text, ArrayBuffer or typed-array frame. Anything else has no text. */
function frameText(data: unknown): string | null {
  if (typeof data === "string") return data;
  const decoder = new TextDecoder();
  if (data instanceof ArrayBuffer) return decoder.decode(new Uint8Array(data));
  if (ArrayBuffer.isView(data)) return decoder.decode(data);
  return null;
}

export function readEnrollmentReply(
  data: unknown,
): { credential: string; permissions: readonly string[]; label?: string } | null {
  const text = frameText(data);
  if (text === null || !text.startsWith("{")) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const frame = parsed as Record<string, unknown>;

  const principalId = frame.principalId;
  const credential = frame.credential;
  if (typeof principalId !== "string" || !principalId || principalId.length > 200) return null;
  if (typeof credential !== "string" || !credential || credential.length > 128) return null;

  // The granted scope is the authority, so it is validated against the real
  // permission tuple rather than a pattern.
  const permissions = RemotePermissionsSchema.safeParse(frame.permissions);
  if (!permissions.success) return null;

  if (frame.label !== undefined && typeof frame.label !== "string") return null;

  return {
    credential,
    permissions: [...permissions.data],
    ...(typeof frame.label === "string" ? { label: frame.label } : {}),
  };
}

/** The granted scope a saved record exposes to a caller that must gate on it. */
export function grantedPermissions(record: SavedStudioRoute): readonly string[] {
  return record.granted;
}
