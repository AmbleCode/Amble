import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { RESULT_MAX_CHARS, type Offer, type Request, type Result } from "../shared/contracts";
import { OPERATIONS, type Operation } from "../shared/operations";

export type PhoneRequest = z.output<typeof Request>;
export type PhoneResult = z.output<typeof Result>;

/** A phone connected to this computer that offers data right now. */
export interface Phone {
  instance: string;
  deviceName: string;
  offers: readonly z.output<typeof Offer>[];
  send(request: PhoneRequest): void;
}

export interface Call {
  agentId: string;
  agentTitle?: string;
  op: Operation;
  args: Record<string, unknown>;
  /** Which phone, from `phones()`, when more than one shares this kind. */
  phoneId?: string;
  signal?: AbortSignal;
}

export type Answer =
  | { ok: true; data: unknown; image?: PhoneResult["image"]; deviceName: string }
  | { ok: false; code: string; message: string };

interface Pending {
  phone: Phone;
  finish(answer: Answer): void;
}

export const NO_PHONE_MESSAGE =
  "No phone is sharing this with you. The person turns it on in Amble on their phone, in this computer's settings under Phone data, and keeps Amble open.";

/**
 * Carries an agent's request to a phone and its answer back. Nothing is stored or logged. Only the
 * computer's owner can register a phone here (plugin calls need that), and the tools refuse anyone
 * but the owner; the phone itself checks what the person shares.
 */
export function createBroker(options: { readTimeoutMs?: number; changeTimeoutMs?: number } = {}) {
  const phones = new Map<string, Phone>();
  const pending = new Map<string, Pending>();

  function drop(phone: Phone): void {
    if (phones.get(phone.instance) === phone) phones.delete(phone.instance);
    for (const waiting of pending.values()) {
      if (waiting.phone !== phone) continue;
      waiting.finish({
        ok: false,
        code: "not_open",
        message: "The phone disconnected before answering. Ask the person to keep Amble open.",
      });
    }
  }

  function send(phone: Phone, call: Call, change: boolean): Promise<Answer> {
    if (call.signal?.aborted) {
      return Promise.resolve({ ok: false, code: "failed", message: "The request was cancelled." });
    }
    const requestId = `phone_${randomUUID()}`;
    const timeoutMs = change
      ? (options.changeTimeoutMs ?? 180_000)
      : (options.readTimeoutMs ?? 30_000);
    let resolve: (answer: Answer) => void = () => {};
    const answered = new Promise<Answer>((settle) => {
      resolve = settle;
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (answer: Answer) => {
      if (!pending.delete(requestId)) return;
      clearTimeout(timer);
      call.signal?.removeEventListener("abort", abort);
      resolve(answer);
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
    pending.set(requestId, { phone, finish });
    try {
      phone.send({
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

  return {
    register(phone: Phone): () => void {
      const earlier = phones.get(phone.instance);
      if (earlier) drop(earlier);
      phones.set(phone.instance, phone);
      return () => drop(phone);
    },

    phones() {
      return [...phones.values()].map((phone) => ({
        phoneId: phone.instance,
        deviceName: phone.deviceName,
        kinds: phone.offers.map((offer) => ({ kind: offer.kind, changes: offer.write })),
      }));
    },

    execute(call: Call): Promise<Answer> {
      const spec = OPERATIONS[call.op];
      const matching = [...phones.values()].filter(
        (phone) =>
          (!call.phoneId || phone.instance === call.phoneId) &&
          phone.offers.some((offer) => offer.kind === spec.kind && (!spec.change || offer.write)),
      );
      if (matching.length === 0) {
        return Promise.resolve({ ok: false, code: "not_shared", message: NO_PHONE_MESSAGE });
      }
      if (matching.length > 1) {
        return Promise.resolve({
          ok: false,
          code: "ambiguous",
          message: `More than one phone shares this. Pass one of these as phone: ${matching
            .map((phone) => `${phone.instance} (${phone.deviceName})`)
            .join(", ")}.`,
        });
      }
      return send(matching[0]!, call, spec.change);
    },

    /** The request id is random and went only to the phone that was asked. */
    receive(result: PhoneResult): void {
      const waiting = pending.get(result.requestId);
      if (!waiting) return;
      if (!result.ok) {
        waiting.finish({
          ok: false,
          code: result.error?.code ?? "failed",
          message: result.error?.message ?? "The phone could not do that.",
        });
        return;
      }
      if (JSON.stringify(result.data ?? null).length > RESULT_MAX_CHARS) {
        waiting.finish({
          ok: false,
          code: "invalid",
          message: "The answer was too large. Ask for a shorter range or fewer items.",
        });
        return;
      }
      waiting.finish({
        ok: true,
        data: result.data ?? null,
        ...(result.image ? { image: result.image } : {}),
        deviceName: waiting.phone.deviceName,
      });
    },
  };
}

export type Broker = ReturnType<typeof createBroker>;
