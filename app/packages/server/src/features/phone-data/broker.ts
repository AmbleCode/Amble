import { randomUUID } from "node:crypto";
import {
  isPhoneDataKind,
  PHONE_DATA_OPERATIONS,
  PHONE_DATA_RESULT_MAX_CHARS,
  type PhoneDataExecuteRequest,
  type PhoneDataKind,
  type PhoneDataOffer,
  type PhoneDataOperation,
  type PhoneDataResult,
} from "@getpaseo/protocol/phone-data";

/** A phone connected to this host that offers data right now. */
export interface PhoneDataClient {
  /** Identifies this registration, so only its own connection can answer for it. */
  id: string;
  /** The client (one person's device) the registration belongs to. */
  clientId: string;
  /** The device belongs to the person who owns this host. */
  owner: boolean;
  deviceName: string;
  offers: readonly PhoneDataOffer[];
  send(request: PhoneDataExecuteRequest): void;
}

export interface PhoneDataRequester {
  clientId: string;
  owner: boolean;
}

export interface SharingPhone {
  phoneId: string;
  deviceName: string;
  kinds: Array<{ kind: PhoneDataKind; changes: boolean }>;
}

export interface PhoneDataCall {
  agentId: string;
  agentTitle?: string;
  op: PhoneDataOperation;
  args: Record<string, unknown>;
  /** Which phone, from `phones()`, when more than one shares this kind. */
  phoneId?: string;
  signal?: AbortSignal;
}

export type PhoneDataAnswer =
  | { ok: true; data: unknown; image?: PhoneDataResult["image"]; deviceName: string }
  | { ok: false; code: string; message: string };

export interface PhoneDataBrokerOptions {
  resolveParentAgentId?: (agentId: string) => string | null | undefined;
  readTimeoutMs?: number;
  /** A change waits for the person to answer on the phone. */
  changeTimeoutMs?: number;
  createRequestId?: () => string;
}

interface Pending {
  phone: PhoneDataClient;
  finish(answer: PhoneDataAnswer): void;
}

const DEFAULT_READ_TIMEOUT_MS = 30_000;
const DEFAULT_CHANGE_TIMEOUT_MS = 180_000;
const MAX_REQUESTERS = 1024;

export const NO_PHONE_MESSAGE =
  "No phone is sharing this with you. The person turns it on in Amble on their phone, in the settings of this computer under Phone data, and keeps Amble open.";

/**
 * Routes an agent's request for phone data to the phone of the person who is asking that agent.
 * Nothing is stored or logged: the answer goes straight back to the tool call.
 *
 * Who may reach a phone: the person whose message the agent is working on, from that same phone,
 * or, for the host owner's own phone, the owner from any of their devices. An agent nobody has
 * written to since the host started, or one a shared-chat guest wrote to last, reaches no phone.
 */
export class PhoneDataBroker {
  private readonly phonesById = new Map<string, PhoneDataClient>();
  private readonly pending = new Map<string, Pending>();
  private readonly requesters = new Map<string, PhoneDataRequester | null>();

  constructor(private readonly options: PhoneDataBrokerOptions = {}) {}

  register(phone: PhoneDataClient): () => void {
    this.phonesById.set(phone.id, phone);
    return () => {
      if (this.phonesById.get(phone.id) !== phone) return;
      this.phonesById.delete(phone.id);
      for (const pending of this.pending.values()) {
        if (pending.phone !== phone) continue;
        pending.finish({
          ok: false,
          code: "not_open",
          message: "The phone disconnected before answering. Ask the person to keep Amble open.",
        });
      }
    };
  }

  /** Records whose message an agent is working on. `null` marks someone who reaches no phone. */
  noteRequester(agentId: string, requester: PhoneDataRequester | null): void {
    this.requesters.delete(agentId);
    this.requesters.set(agentId, requester);
    if (this.requesters.size <= MAX_REQUESTERS) return;
    const oldest = this.requesters.keys().next().value;
    if (oldest !== undefined) this.requesters.delete(oldest);
  }

  /** The phones this agent may ask, with what each shares. */
  phones(agentId: string): SharingPhone[] {
    return this.reachable(agentId).map((phone) => ({
      phoneId: phone.id,
      deviceName: phone.deviceName,
      kinds: phone.offers.flatMap((offer) =>
        isPhoneDataKind(offer.kind) ? [{ kind: offer.kind, changes: offer.write }] : [],
      ),
    }));
  }

  async execute(call: PhoneDataCall): Promise<PhoneDataAnswer> {
    const spec = PHONE_DATA_OPERATIONS[call.op];
    const candidates = this.reachable(call.agentId).filter((phone) =>
      phone.offers.some((offer) => offer.kind === spec.kind && (!spec.change || offer.write)),
    );
    const matching = call.phoneId
      ? candidates.filter((phone) => phone.id === call.phoneId)
      : candidates;
    if (matching.length === 0) return { ok: false, code: "not_shared", message: NO_PHONE_MESSAGE };
    if (matching.length > 1) {
      return {
        ok: false,
        code: "ambiguous",
        message: `More than one phone shares this. Pass one of these as phone: ${matching
          .map((phone) => `${phone.id} (${phone.deviceName})`)
          .join(", ")}.`,
      };
    }
    return this.send(matching[0]!, call, spec.change);
  }

  /** Takes an answer only from the connection the request was sent to. */
  receiveResponse(result: PhoneDataResult, sourceRegistrationIds: ReadonlySet<string>): void {
    const pending = this.pending.get(result.requestId);
    if (!pending || !sourceRegistrationIds.has(pending.phone.id)) return;
    if (!result.ok) {
      pending.finish({
        ok: false,
        code: result.error?.code ?? "failed",
        message: result.error?.message ?? "The phone could not do that.",
      });
      return;
    }
    if (JSON.stringify(result.data ?? null).length > PHONE_DATA_RESULT_MAX_CHARS) {
      pending.finish({
        ok: false,
        code: "invalid",
        message: "The answer was too large. Ask for a shorter range or fewer items.",
      });
      return;
    }
    pending.finish({
      ok: true,
      data: result.data ?? null,
      ...(result.image ? { image: result.image } : {}),
      deviceName: pending.phone.deviceName,
    });
  }

  private reachable(agentId: string): PhoneDataClient[] {
    const requester = this.requesterOf(agentId);
    if (!requester) return [];
    return [...this.phonesById.values()].filter(
      (phone) => phone.clientId === requester.clientId || (phone.owner && requester.owner),
    );
  }

  /** A subagent follows the nearest parent a person has written to. */
  private requesterOf(agentId: string): PhoneDataRequester | null {
    const visited = new Set<string>();
    let current: string | null | undefined = agentId;
    while (current && !visited.has(current)) {
      const requester = this.requesters.get(current);
      if (requester !== undefined) return requester;
      visited.add(current);
      current = this.options.resolveParentAgentId?.(current);
    }
    return null;
  }

  private send(
    phone: PhoneDataClient,
    call: PhoneDataCall,
    change: boolean,
  ): Promise<PhoneDataAnswer> {
    if (call.signal?.aborted) {
      return Promise.resolve({ ok: false, code: "failed", message: "The request was cancelled." });
    }
    const requestId = this.options.createRequestId?.() ?? `phone_${randomUUID()}`;
    const timeoutMs = change
      ? (this.options.changeTimeoutMs ?? DEFAULT_CHANGE_TIMEOUT_MS)
      : (this.options.readTimeoutMs ?? DEFAULT_READ_TIMEOUT_MS);
    let resolve: (answer: PhoneDataAnswer) => void = () => {};
    const answered = new Promise<PhoneDataAnswer>((settle) => {
      resolve = settle;
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (answer: PhoneDataAnswer) => {
      if (this.pending.delete(requestId)) {
        clearTimeout(timer);
        call.signal?.removeEventListener("abort", abort);
        resolve(answer);
      }
    };
    const abort = () =>
      finish({ ok: false, code: "failed", message: "The request was cancelled." });
    timer = setTimeout(
      () =>
        finish({
          ok: false,
          code: "not_open",
          message: change
            ? "Nobody answered on the phone in time, so nothing was reported as done."
            : "The phone did not answer. Ask the person to open Amble on it.",
        }),
      timeoutMs,
    );
    timer.unref?.();
    call.signal?.addEventListener("abort", abort);
    this.pending.set(requestId, { phone, finish });
    try {
      phone.send({
        type: "phone.data.execute.request",
        requestId,
        agentId: call.agentId,
        ...(call.agentTitle ? { agentTitle: call.agentTitle.slice(0, 200) } : {}),
        op: call.op,
        args: call.args,
        timeoutMs,
      });
    } catch {
      finish({ ok: false, code: "not_open", message: "The phone could not be reached." });
    }
    return answered;
  }
}
