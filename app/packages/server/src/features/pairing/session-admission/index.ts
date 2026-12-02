import { SidebarSyncExchangeRequestSchema } from "@getpaseo/protocol/sidebar-sync";
import type { SessionOutboundMessage } from "../../../server/messages.js";
import { rejectBotsFrame } from "../../agent-session/bots/bot-sync/index.js";
import { rejectBotsRunAuditFrame } from "../../agent-session/bots/run-audit/index.js";

/**
 * Pre-parse admission for Amble message families that carry credentials or owner-only data.
 * The websocket server calls this after `JSON.parse` and before schema validation, so a refused
 * caller's fields never reach validation or dispatch. Returning `true` means the frame was
 * handled (refused) and dispatch must stop.
 */
export interface PreparseSessionAuthority {
  allowsOwnerAccountTransfer(): boolean;
  allowsHarnessExperiments(): boolean;
  allowsSidebarSync(): boolean;
  allowsSongCapability(capability: "bots"): boolean;
}

export interface PreparseFrameInput {
  parsed: unknown;
  /** Absent when no session is attached; every guarded family then fails closed. */
  authority: PreparseSessionAuthority | undefined;
  /** Replies on the same connection that sent the frame. */
  reply: (message: SessionOutboundMessage) => void;
}

interface SessionEnvelope {
  message?: { type?: string; requestId?: unknown };
}

function sessionEnvelope(parsed: unknown): SessionEnvelope | null {
  if (!parsed || typeof parsed !== "object") return null;
  if (!("type" in parsed) || parsed.type !== "session") return null;
  return parsed as SessionEnvelope;
}

function boundedId(value: unknown, max: number): string | null {
  return typeof value === "string" && value.length > 0 && value.length <= max ? value : null;
}

function denyOwnerAccountTransfer(
  envelope: SessionEnvelope,
  authority: PreparseSessionAuthority | undefined,
  reply: PreparseFrameInput["reply"],
): boolean {
  if (envelope.message?.type !== "owner.accounts.transfer.request") return false;
  if (authority?.allowsOwnerAccountTransfer()) return false;
  // Owner authority before parsing any transfer payload: a credential-bearing request from
  // anyone else is refused without its fields reaching schema validation or dispatch.
  const id = boundedId(envelope.message.requestId, 200);
  if (id)
    reply({
      type: "rpc_error",
      payload: {
        requestId: id,
        requestType: "owner.accounts.transfer.request",
        error: "OWNER_ACCOUNT_DENIED",
        code: "permission_denied",
      },
    });
  return true;
}

function denyHarnessExperiment(
  envelope: SessionEnvelope,
  authority: PreparseSessionAuthority | undefined,
  reply: PreparseFrameInput["reply"],
): boolean {
  const type = envelope.message?.type;
  if (type !== "harness_experiment_get_request" && type !== "harness_experiment_set_request")
    return false;
  if (authority?.allowsHarnessExperiments()) return false;
  // Authenticate this family before schema parsing, so denied callers cannot
  // make malformed fields reach validation or receive project diagnostics.
  const id = boundedId(envelope.message?.requestId, 128);
  if (id)
    reply({
      type: "rpc_error",
      payload: {
        requestId: id,
        requestType: type,
        code: "HARNESS_EXPERIMENT_DENIED",
        error: "HARNESS_EXPERIMENT_DENIED",
      },
    });
  return true;
}

function rejectSidebarSync(
  envelope: SessionEnvelope,
  authority: PreparseSessionAuthority | undefined,
  reply: PreparseFrameInput["reply"],
): boolean {
  if (envelope.message?.type !== "sidebar.sync.exchange.request") return false;
  // Global presentation is Owner data. Admission precedes schema validation, and
  // validation failures never echo opaque keys, group names or source paths.
  let code: "permission_denied" | "SIDEBAR_SYNC_INVALID";
  if (!authority?.allowsSidebarSync()) code = "permission_denied";
  else if (!SidebarSyncExchangeRequestSchema.safeParse(envelope.message).success)
    code = "SIDEBAR_SYNC_INVALID";
  else return false;
  const id = boundedId(envelope.message.requestId, 200);
  if (id)
    reply({
      type: "rpc_error",
      payload: {
        requestId: id,
        requestType: "sidebar.sync.exchange.request",
        code,
        error: code,
      },
    });
  return true;
}

/** Bots sync and its run audit are Owner data; each owns its refusal codes and size limit. */
function rejectBots(
  envelope: SessionEnvelope,
  authority: PreparseSessionAuthority | undefined,
  reply: PreparseFrameInput["reply"],
): boolean {
  const raw = envelope as Parameters<typeof rejectBotsFrame>[0];
  const ports = {
    ownerAllowed: () => authority?.allowsSongCapability("bots") === true,
    emit: reply,
  };
  return rejectBotsFrame(raw, ports) || rejectBotsRunAuditFrame(raw, ports);
}

/** True when the frame was refused and must not be validated or dispatched. */
export function rejectPreparseFrame(input: PreparseFrameInput): boolean {
  const envelope = sessionEnvelope(input.parsed);
  if (!envelope) return false;
  return (
    denyOwnerAccountTransfer(envelope, input.authority, input.reply) ||
    denyHarnessExperiment(envelope, input.authority, input.reply) ||
    rejectSidebarSync(envelope, input.authority, input.reply) ||
    rejectBots(envelope, input.authority, input.reply)
  );
}
