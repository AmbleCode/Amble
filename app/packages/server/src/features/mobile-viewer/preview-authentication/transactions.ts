import { randomBytes } from "node:crypto";
import {
  PREVIEW_AUTH_TIMEOUT_MS,
  type PreviewAuthIntent,
  type PreviewAuthResponse,
  type PreviewAuthSignal,
} from "@getpaseo/protocol/preview-authentication";
import type { PreviewAuthConfigurationSnapshot } from "./configuration.js";

export interface PreviewAuthScope {
  principalId: string;
  token: string;
  target: { workspaceId: string; scriptName: string };
  renderId?: string;
}
interface Record {
  scope: PreviewAuthScope;
  lease: AbortSignal;
  viewer?: AbortSignal;
  intent: PreviewAuthIntent;
  fingerprint: string;
  documentId?: string;
  response: PreviewAuthResponse;
  signal: PreviewAuthSignal;
  abort(): void;
  cancelTimer(): void;
  busy: boolean;
  delivery?: AbortController;
}
interface Dependencies {
  now(): number;
  schedule(fn: () => void, delay: number): () => void;
}
function sameScope(a: PreviewAuthScope, b: PreviewAuthScope) {
  return (
    a.principalId === b.principalId &&
    a.token === b.token &&
    a.renderId === b.renderId &&
    a.target.workspaceId === b.target.workspaceId &&
    a.target.scriptName === b.target.scriptName
  );
}
/** Signal transport only. App authentication/session issuance is never performed here. */
export class PreviewAuthenticationTransactions {
  private records = new Map<string, Record>();
  private closed = false;
  constructor(
    private dependencies: Dependencies = {
      now: Date.now,
      schedule: (fn, delay) => {
        const timer = setTimeout(fn, delay);
        timer.unref();
        return () => clearTimeout(timer);
      },
    },
  ) {}

  begin(input: {
    scope: PreviewAuthScope;
    lease: AbortSignal;
    viewer?: AbortSignal;
    intent: PreviewAuthIntent;
    configuration: PreviewAuthConfigurationSnapshot;
    documentId?: string;
  }): PreviewAuthResponse {
    if (this.closed || input.lease.aborted || input.viewer?.aborted)
      throw new Error("PREVIEW_ACCESS_DENIED");
    const provider = input.configuration.configuration.providers.find(
      (p) => p.id === input.intent.providerId && p.scripts.includes(input.scope.target.scriptName),
    );
    if (!provider) throw new Error("PREVIEW_AUTH_SETUP_REQUIRED");
    for (const [id, record] of this.records) {
      if (record.response.state !== "pending" || !sameScope(record.scope, input.scope)) continue;
      if (
        record.lease !== input.lease ||
        record.viewer !== input.viewer ||
        record.fingerprint !== input.configuration.fingerprint ||
        record.documentId !== input.documentId
      ) {
        this.remove(id);
        continue;
      }
      if (this.dependencies.now() >= record.response.expiresAt!) {
        this.terminal(id, record, "expired");
        continue;
      }
      if (
        record.intent.appAttemptId === input.intent.appAttemptId &&
        record.intent.providerId === input.intent.providerId &&
        record.documentId === input.documentId &&
        record.fingerprint === input.configuration.fingerprint
      )
        return this.response(record);
      throw new Error("PREVIEW_AUTH_REPLAY");
    }
    this.reserveRecord();
    const attemptId = randomBytes(24).toString("base64url");
    const launch = new URL(provider.launch.path, provider.launch.origin);
    launch.searchParams.set("request", input.intent.appAttemptId);
    const startedAt = this.dependencies.now();
    const signal: PreviewAuthSignal = {
      version: 1,
      appAttemptId: input.intent.appAttemptId,
      outcome: "returned",
      completion: provider.completion,
      deadline: { issuedAt: startedAt, expiresAt: startedAt + PREVIEW_AUTH_TIMEOUT_MS },
      ...(input.documentId ? { documentId: input.documentId } : {}),
    };
    const record: Record = {
      scope: { ...input.scope, target: { ...input.scope.target } },
      lease: input.lease,
      viewer: input.viewer,
      intent: { ...input.intent },
      fingerprint: input.configuration.fingerprint,
      documentId: input.documentId,
      signal,
      busy: false,
      response: {
        type: "lyre.preview.auth.status",
        state: "pending",
        attemptId,
        appAttemptId: input.intent.appAttemptId,
        providerLabel: provider.label,
        hostname: launch.hostname,
        launchUrl: launch.href,
        expiresAt: signal.deadline.expiresAt,
      },
      abort: () => this.remove(attemptId),
      cancelTimer: () => {},
    };
    this.records.set(attemptId, record);
    input.lease.addEventListener("abort", record.abort, { once: true });
    input.viewer?.addEventListener("abort", record.abort, { once: true });
    record.cancelTimer = this.dependencies.schedule(
      () => this.terminal(attemptId, record, "expired"),
      PREVIEW_AUTH_TIMEOUT_MS,
    );
    return this.response(record);
  }

  private reserveRecord() {
    if ([...this.records.values()].filter((r) => r.response.state === "pending").length >= 128)
      throw new Error("PREVIEW_BUFFER_LIMIT");
    if (this.records.size >= 256) {
      const receipt = [...this.records].find(([, r]) => r.response.state !== "pending");
      if (receipt) this.remove(receipt[0]);
      else throw new Error("PREVIEW_BUFFER_LIMIT");
    }
  }
  private require(input: {
    scope: PreviewAuthScope;
    lease: AbortSignal;
    attemptId: string;
    fingerprint: string;
  }) {
    const record = this.records.get(input.attemptId);
    if (
      this.closed ||
      !record ||
      !sameScope(record.scope, input.scope) ||
      record.lease !== input.lease ||
      record.lease.aborted ||
      record.viewer?.aborted
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    if (record.fingerprint !== input.fingerprint) {
      this.remove(input.attemptId);
      throw new Error("PREVIEW_AUTH_CHANGED");
    }
    if (
      record.response.state === "pending" &&
      this.dependencies.now() >= record.response.expiresAt!
    )
      this.terminal(input.attemptId, record, "expired");
    return record;
  }
  private response(record: Record): PreviewAuthResponse {
    return {
      ...record.response,
      remainingMs: Math.max(
        0,
        Math.min(PREVIEW_AUTH_TIMEOUT_MS, record.response.expiresAt! - this.dependencies.now()),
      ),
    };
  }
  status(input: Parameters<PreviewAuthenticationTransactions["require"]>[0]): PreviewAuthResponse {
    return this.response(this.require(input));
  }
  async finish(
    input: Parameters<PreviewAuthenticationTransactions["require"]>[0] & {
      outcome: "returned" | "cancelled";
      deliver?(
        signal: PreviewAuthSignal,
        guard: { signal: AbortSignal; assertCurrent(): void },
      ): Promise<void>;
    },
  ): Promise<PreviewAuthResponse> {
    const record = this.require(input);
    if (record.response.state === "expired") throw new Error("PREVIEW_AUTH_EXPIRED");
    if (record.response.state !== "pending" || record.busy) throw new Error("PREVIEW_AUTH_REPLAY");
    record.busy = true;
    const delivery = new AbortController();
    record.delivery = delivery;
    const signal = {
      ...record.signal,
      outcome: input.outcome,
      deadline: { ...record.signal.deadline, issuedAt: this.dependencies.now() },
    };
    const assertCurrent = () => {
      const current = this.require(input);
      if (
        current.response.state === "expired" ||
        this.dependencies.now() >= signal.deadline.expiresAt
      )
        throw new Error("PREVIEW_AUTH_EXPIRED");
      if (
        delivery.signal.aborted ||
        current !== record ||
        current.delivery !== delivery ||
        current.response.state !== "pending"
      )
        throw new Error("PREVIEW_AUTH_CHANGED");
    };
    try {
      assertCurrent();
      await input.deliver?.(signal, { signal: delivery.signal, assertCurrent });
      assertCurrent();
      this.terminal(input.attemptId, record, input.outcome, signal);
      return this.response(record);
    } finally {
      record.busy = false;
      delivery.abort(new Error("PREVIEW_AUTH_CHANGED"));
      if (record.delivery === delivery) record.delivery = undefined;
    }
  }
  reconcileDocument(scope: PreviewAuthScope, documentId: string | undefined) {
    for (const [id, record] of this.records)
      if (
        record.response.state === "pending" &&
        sameScope(record.scope, scope) &&
        record.documentId !== documentId
      )
        this.remove(id);
  }
  invalidateScope(scope: PreviewAuthScope) {
    for (const [id, record] of this.records) if (sameScope(record.scope, scope)) this.remove(id);
  }
  private terminal(
    id: string,
    record: Record,
    state: "returned" | "cancelled" | "expired",
    signal?: PreviewAuthSignal,
  ) {
    if (record.response.state !== "pending") return;
    record.cancelTimer();
    if (state === "expired") record.delivery?.abort(new Error("PREVIEW_AUTH_EXPIRED"));
    record.response = {
      ...record.response,
      state,
      ...(signal ? { signal } : {}),
      ...(state === "expired" ? { code: "PREVIEW_AUTH_EXPIRED" as const } : {}),
    };
    record.cancelTimer = this.dependencies.schedule(() => this.remove(id), 60_000);
  }
  private remove(id: string) {
    const record = this.records.get(id);
    if (!record) return;
    this.records.delete(id);
    record.delivery?.abort(new Error("PREVIEW_AUTH_CHANGED"));
    record.cancelTimer();
    record.lease.removeEventListener("abort", record.abort);
    record.viewer?.removeEventListener("abort", record.abort);
  }
  close() {
    this.closed = true;
    for (const id of this.records.keys()) this.remove(id);
  }
}
