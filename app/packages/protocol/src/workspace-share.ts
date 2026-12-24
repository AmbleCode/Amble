// Sharing one chat through a link (Amble-owned, ADR-0357 and ADR-0385). Anyone with the link
// can join until it expires or is revoked; identifiers keep the `workspace-share` name.
// Two separate wire surfaces live here:
//  1. Owner session RPCs (`workspace.share.*`), added to the session unions by messages.ts.
//  2. Guest frames (`amble.workspace-share.*`). They travel on the encrypted LAN or relay
//     admission door and never become a daemon session.
// The link and guest messages follow bendavid/paseo-collab bc58ca1bdd (shared/guest-protocol.ts
// and server/links.ts; MIT License, Copyright (c) 2026 Josh Bendavid), modified for Amble.
import { z } from "zod";
import { OwnerLanOfferSchema } from "./owner-lan.js";
import { RemoteOfferSchema } from "./remote-access.js";
import { OWNER_LAN_EMIT } from "./amble-wire-names.js";
import type { GuestItem } from "./workspace-share-guest.js";

export const WORKSPACE_SHARE_MAX_PROMPT_CHARS = 20_000;
/** A link ends this long after it was made, or after the Owner last renewed it. */
export const WORKSPACE_SHARE_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** The lifetimes a link can be given; anything else is rounded to the nearest of these. */
export const WORKSPACE_SHARE_DURATIONS_MS = [
  60 * 60 * 1000,
  24 * 60 * 60 * 1000,
  WORKSPACE_SHARE_LINK_TTL_MS,
] as const;
/** What a guest on a link may do. Older computers know only "send". */
export const WorkspaceShareModeSchema = z.enum(["view", "send"]);
export type WorkspaceShareMode = z.infer<typeof WorkspaceShareModeSchema>;
/** How long before the end both sides are warned. */
export const WORKSPACE_SHARE_WARNING_MS = 24 * 60 * 60 * 1000;
/** People connected to one link at once. */
export const WORKSPACE_SHARE_MAX_GUESTS = 8;
/** How often a connected guest says it is still there. */
export const WORKSPACE_SHARE_PING_MS = 60_000;
/** Version of the guest messages, carried in the link. */
export const WORKSPACE_SHARE_PROTOCOL_VERSION = 1;
export const WORKSPACE_SHARE_LINK_PREFIX = "amble://shared-chat#";
export const WORKSPACE_SHARE_FRAME_PREFIX = "amble.workspace-share.";
/** Marks a collaborator's prompt in the shared chat's timeline. */
export const WORKSPACE_SHARE_MESSAGE_ID_PREFIX = "amble-share-";

const shortId = z.string().min(1).max(200);
const secretToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const diagnosticCode = z.string().regex(/^WORKSPACE_SHARE_[A-Z_]{2,48}$/);

// ---------------------------------------------------------------------------
// Owner session RPCs
// ---------------------------------------------------------------------------

export interface WorkspaceShareSummary {
  id: string;
  workspaceId: string;
  workspaceLabel: string;
  agentId: string;
  title: string;
  state: string;
  createdAt: number;
  expiresAt: number;
  /** Names of the people connected now. */
  participants: string[];
  endedReason: string | null;
  endedAt: number | null;
  /** COMPAT(workspaceShareViewOnly): absent from older computers, whose links always allow sending. */
  mode?: WorkspaceShareMode;
}

// Typed by name, here and in the response messages below: the session message list is at the size
// the compiler can write into a declaration file, and inferring these into it exceeds it (TS7056).
// No wire change.
export const WorkspaceShareSummarySchema: z.ZodType<WorkspaceShareSummary, WorkspaceShareSummary> =
  z.object({
    id: z.string(),
    workspaceId: z.string(),
    workspaceLabel: z.string(),
    agentId: z.string(),
    title: z.string(),
    /** live, or ended: revoked, expired, or the chat closed. */
    state: z.string(),
    createdAt: z.number(),
    expiresAt: z.number(),
    participants: z.array(z.string()),
    endedReason: z.string().nullable(),
    endedAt: z.number().nullable(),
    mode: WorkspaceShareModeSchema.optional(),
  });

export const WorkspaceShareInspectRequestMessageSchema = z.object({
  type: z.literal("workspace.share.inspect.request"),
  agentId: z.string(),
  requestId: z.string(),
});

export const WorkspaceShareCreateRequestMessageSchema = z.object({
  type: z.literal("workspace.share.create.request"),
  agentId: z.string(),
  requestId: z.string(),
  /** The Owner accepted the warning. The host creates no link without it. */
  acceptedRisk: z.boolean().optional(),
  /** COMPAT(workspaceShareViewOnly): older computers ignore these and make a link that can send. */
  mode: WorkspaceShareModeSchema.optional(),
  durationMs: z.number().int().positive().optional(),
});

export const WorkspaceShareListRequestMessageSchema = z.object({
  type: z.literal("workspace.share.list_shares.request"),
  requestId: z.string(),
});

export const WorkspaceShareRevokeRequestMessageSchema = z.object({
  type: z.literal("workspace.share.revoke.request"),
  shareId: z.string(),
  requestId: z.string(),
});

export const WorkspaceShareRenewRequestMessageSchema = z.object({
  type: z.literal("workspace.share.renew.request"),
  shareId: z.string(),
  requestId: z.string(),
});

export interface WorkspaceShareInspectPayload {
  requestId: string;
  agentId: string;
  workspaceLabel: string;
  title: string;
  eligible: boolean;
  code: string | null;
  /** The permission mode the chat runs in now, for the warning. */
  mode?: string | null;
  reachable: { lan: boolean; relay: boolean };
  error: string | null;
}

export interface WorkspaceShareCreatePayload {
  requestId: string;
  invitation: string | null;
  share: WorkspaceShareSummary | null;
  error: string | null;
}

export interface WorkspaceShareListPayload {
  requestId: string;
  shares: WorkspaceShareSummary[];
  error: string | null;
}

export interface WorkspaceShareChangePayload {
  requestId: string;
  share: WorkspaceShareSummary | null;
  error: string | null;
}

const ownerFailure = {
  /** Diagnostic code, or null on success. */
  error: z.string().nullable(),
};

const inspectPayload: z.ZodType<WorkspaceShareInspectPayload, WorkspaceShareInspectPayload> =
  z.object({
    requestId: z.string(),
    agentId: z.string(),
    workspaceLabel: z.string(),
    title: z.string(),
    eligible: z.boolean(),
    /** Why this chat can't be shared. Null when it can. */
    code: z.string().nullable(),
    mode: z.string().nullable().optional(),
    /** A collaborator needs the local network door or the relay to reach this computer. */
    reachable: z.object({ lan: z.boolean(), relay: z.boolean() }),
    ...ownerFailure,
  });

export interface WorkspaceShareInspectResponseMessageSchemaType extends z.ZodObject<
  {
    type: z.ZodLiteral<"workspace.share.inspect.response">;
    payload: z.ZodType<WorkspaceShareInspectPayload, WorkspaceShareInspectPayload>;
  },
  z.core.$strip
> {}
export const WorkspaceShareInspectResponseMessageSchema: WorkspaceShareInspectResponseMessageSchemaType =
  z.object({
    type: z.literal("workspace.share.inspect.response"),
    payload: inspectPayload,
  });

const createPayload: z.ZodType<WorkspaceShareCreatePayload, WorkspaceShareCreatePayload> = z.object(
  {
    requestId: z.string(),
    /** The link, shown once: the host keeps only a digest of its secret. */
    invitation: z.string().nullable(),
    share: WorkspaceShareSummarySchema.nullable(),
    ...ownerFailure,
  },
);

export interface WorkspaceShareCreateResponseMessageSchemaType extends z.ZodObject<
  {
    type: z.ZodLiteral<"workspace.share.create.response">;
    payload: z.ZodType<WorkspaceShareCreatePayload, WorkspaceShareCreatePayload>;
  },
  z.core.$strip
> {}
export const WorkspaceShareCreateResponseMessageSchema: WorkspaceShareCreateResponseMessageSchemaType =
  z.object({
    type: z.literal("workspace.share.create.response"),
    payload: createPayload,
  });

const listPayload: z.ZodType<WorkspaceShareListPayload, WorkspaceShareListPayload> = z.object({
  requestId: z.string(),
  shares: z.array(WorkspaceShareSummarySchema),
  ...ownerFailure,
});

export interface WorkspaceShareListResponseMessageSchemaType extends z.ZodObject<
  {
    type: z.ZodLiteral<"workspace.share.list_shares.response">;
    payload: z.ZodType<WorkspaceShareListPayload, WorkspaceShareListPayload>;
  },
  z.core.$strip
> {}
export const WorkspaceShareListResponseMessageSchema: WorkspaceShareListResponseMessageSchemaType =
  z.object({
    type: z.literal("workspace.share.list_shares.response"),
    payload: listPayload,
  });

const shareChangePayload: z.ZodType<WorkspaceShareChangePayload, WorkspaceShareChangePayload> =
  z.object({
    requestId: z.string(),
    share: WorkspaceShareSummarySchema.nullable(),
    ...ownerFailure,
  });

export interface WorkspaceShareRevokeResponseMessageSchemaType extends z.ZodObject<
  {
    type: z.ZodLiteral<"workspace.share.revoke.response">;
    payload: z.ZodType<WorkspaceShareChangePayload, WorkspaceShareChangePayload>;
  },
  z.core.$strip
> {}
export const WorkspaceShareRevokeResponseMessageSchema: WorkspaceShareRevokeResponseMessageSchemaType =
  z.object({
    type: z.literal("workspace.share.revoke.response"),
    payload: shareChangePayload,
  });

export interface WorkspaceShareRenewResponseMessageSchemaType extends z.ZodObject<
  {
    type: z.ZodLiteral<"workspace.share.renew.response">;
    payload: z.ZodType<WorkspaceShareChangePayload, WorkspaceShareChangePayload>;
  },
  z.core.$strip
> {}
export const WorkspaceShareRenewResponseMessageSchema: WorkspaceShareRenewResponseMessageSchemaType =
  z.object({
    type: z.literal("workspace.share.renew.response"),
    payload: shareChangePayload,
  });

// ---------------------------------------------------------------------------
// Link
// ---------------------------------------------------------------------------

/**
 * A browser cannot set request headers, so a guest in one offers this proof to get past the
 * sharing computer's local-network upgrade check. It is HMAC-SHA256 of the message below, keyed by
 * SHA-256 of the link's secret. It gates the upgrade only; joining still needs the secret.
 */
export function workspaceShareLanProofMessage(serverId: string): string {
  return `amble.workspace-share.lan.v1\0${serverId}`;
}

/** What a link says: which share, its secret, when it ends and how to reach the computer. */
export interface WorkspaceShareLink {
  shareId: string;
  secret: string;
  /** Lets the app say when the link ends; the computer is the authority. */
  expiresAt: number;
  relay?: z.infer<typeof RemoteOfferSchema>;
  lan?: z.infer<typeof OwnerLanOfferSchema>;
}

/** base64url keeps the key intact inside a fragment, where `+` would read as a space. */
const toUrlKey = (key: string) => key.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function fromUrlKey(value: string): string {
  const standard = value.replace(/-/g, "+").replace(/_/g, "/");
  return standard + "=".repeat((4 - (standard.length % 4)) % 4);
}

export function encodeWorkspaceShareLink(link: WorkspaceShareLink): string {
  const host = link.relay ?? link.lan;
  if (!host) throw new Error("WORKSPACE_SHARE_NO_ROUTE");
  const fragment = new URLSearchParams({ v: String(WORKSPACE_SHARE_PROTOCOL_VERSION) });
  if (link.relay) {
    fragment.set("relay", link.relay.relayEndpoint);
    fragment.set("tls", link.relay.relayUseTls ? "1" : "0");
  }
  if (link.lan) fragment.set("lan", `${link.lan.endpoint.address}:${link.lan.endpoint.port}`);
  fragment.set("id", host.serverId);
  fragment.set("k", toUrlKey(host.daemonPublicKeyB64));
  fragment.set("s", link.secret);
  fragment.set("share", link.shareId);
  fragment.set("exp", String(link.expiresAt));
  return WORKSPACE_SHARE_LINK_PREFIX + fragment.toString();
}

const linkFields = z.object({
  v: z.literal(String(WORKSPACE_SHARE_PROTOCOL_VERSION)),
  id: shortId,
  k: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  s: secretToken,
  share: shortId,
  exp: z.coerce.number().int().positive(),
  relay: z.string().optional(),
  tls: z.enum(["0", "1"]).optional(),
  lan: z.string().optional(),
});

export function parseWorkspaceShareLink(input: string): WorkspaceShareLink {
  const value = input.trim();
  try {
    if (value.length > 2048 || !value.startsWith(WORKSPACE_SHARE_LINK_PREFIX)) throw new Error();
    const params = new URLSearchParams(value.slice(WORKSPACE_SHARE_LINK_PREFIX.length));
    const fields = linkFields.parse(Object.fromEntries(params));
    const identity = { serverId: fields.id, daemonPublicKeyB64: fromUrlKey(fields.k) };
    const link: WorkspaceShareLink = {
      shareId: fields.share,
      secret: fields.s,
      expiresAt: fields.exp,
    };
    if (fields.relay)
      link.relay = RemoteOfferSchema.parse({
        ...identity,
        relayEndpoint: fields.relay,
        relayUseTls: fields.tls !== "0",
      });
    if (fields.lan) {
      const at = fields.lan.lastIndexOf(":");
      link.lan = OwnerLanOfferSchema.parse({
        ...identity,
        kind: OWNER_LAN_EMIT,
        endpoint: { address: fields.lan.slice(0, at), port: Number(fields.lan.slice(at + 1)) },
      });
    }
    if (!link.relay && !link.lan) throw new Error();
    return link;
  } catch {
    throw new Error("WORKSPACE_SHARE_INVITATION_INVALID");
  }
}

// ---------------------------------------------------------------------------
// Guest frames
// ---------------------------------------------------------------------------

/** A chat's state as a guest sees it. */
export const WorkspaceShareAgentStatusSchema = z.enum([
  "idle",
  "working",
  "waiting_for_owner",
  "error",
  "unavailable",
]);

/** From guests. Strict: no frame names a chat, model, mode or setting. */
export const WorkspaceShareGuestFrameSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("amble.workspace-share.hello"),
      v: z.literal(WORKSPACE_SHARE_PROTOCOL_VERSION),
      shareId: shortId,
      secret: secretToken,
      name: z.string().max(200).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("amble.workspace-share.prompt"),
      text: z.string().trim().min(1).max(WORKSPACE_SHARE_MAX_PROMPT_CHARS),
    })
    .strict(),
  z
    .object({ type: z.literal("amble.workspace-share.set_name"), name: z.string().max(200) })
    .strict(),
  /** Says the guest is still there; a silent connection is dropped to free its place. */
  z.object({ type: z.literal("amble.workspace-share.ping") }).strict(),
]);

/** An item is shown by its `type`; a kind this app does not know is skipped. */
const guestItem = z.custom<GuestItem>(
  (value) => typeof value === "object" && value !== null && "type" in value,
);

export const WorkspaceShareHostFrameSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("amble.workspace-share.welcome"),
    workspaceLabel: z.string(),
    title: z.string(),
    /** The sharing computer's display name; absent from older computers. */
    computerName: z.string().max(200).optional(),
    status: WorkspaceShareAgentStatusSchema,
    expiresAt: z.number(),
    guestName: z.string(),
    /** Absent from older computers: treat as "send". */
    mode: WorkspaceShareModeSchema.optional(),
  }),
  z.object({ type: z.literal("amble.workspace-share.renamed"), guestName: z.string() }),
  z.object({ type: z.literal("amble.workspace-share.participants"), names: z.array(z.string()) }),
  /** Replaces the guest's history. Long histories continue in `snapshot_more`. */
  z.object({ type: z.literal("amble.workspace-share.snapshot"), items: z.array(guestItem) }),
  z.object({ type: z.literal("amble.workspace-share.snapshot_more"), items: z.array(guestItem) }),
  z.object({ type: z.literal("amble.workspace-share.item"), item: guestItem }),
  z.object({
    type: z.literal("amble.workspace-share.status"),
    status: WorkspaceShareAgentStatusSchema,
    expiresAt: z.number(),
  }),
  z.object({ type: z.literal("amble.workspace-share.prompt_accepted") }),
  z.object({ type: z.literal("amble.workspace-share.prompt_rejected"), code: diagnosticCode }),
  /** Sent just before the computer closes the connection: transports replace close codes. */
  z.object({ type: z.literal("amble.workspace-share.closed"), code: diagnosticCode }),
]);

export type WorkspaceShareGuestFrame = z.infer<typeof WorkspaceShareGuestFrameSchema>;
export type WorkspaceShareHostFrame = z.infer<typeof WorkspaceShareHostFrameSchema>;
export type WorkspaceShareAgentStatus = z.infer<typeof WorkspaceShareAgentStatusSchema>;
