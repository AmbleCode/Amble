import { randomUUID } from "node:crypto";
import {
  remoteModelFailureMessage,
  type RemoteModelFailureDetails,
} from "@getpaseo/protocol/remote-models";

export interface RemoteModelRef {
  sourceServerId: string;
  provider: string;
  model: string;
}

export type RemoteModelFailureCode =
  | "REMOTE_MODEL_OFFLINE"
  | "REMOTE_MODEL_DENIED"
  | "REMOTE_MODEL_LIMIT_REACHED"
  | "REMOTE_MODEL_BUSY"
  | "REMOTE_MODEL_CANCELED"
  | "REMOTE_MODEL_TIMEOUT"
  | "REMOTE_MODEL_FAILED";

export class RemoteModelError extends Error {
  readonly code: RemoteModelFailureCode;
  readonly failure?: RemoteModelFailureDetails;
  constructor(code: RemoteModelFailureCode, failure?: RemoteModelFailureDetails) {
    super(
      `${failure?.message ?? remoteModelFailureMessage(code)}${failure?.diagnostic ? `\n\n${failure.diagnostic}` : ""}\n[${code}]`,
    );
    this.code = code;
    this.failure = failure;
    this.name = "RemoteModelError";
  }
}

export interface RemoteModelTransport<Request> {
  /** Admission belongs to the host. This must recheck the live grant. */
  isAuthorized(): boolean;
  send(request: { requestId: string; model: RemoteModelRef; input: Request }): void;
  cancel(requestId: string): void;
}

export interface RemoteModelBinding<Request, Response> {
  readonly signal: AbortSignal;
  assertActive(): void;
  complete(input: Request, signal?: AbortSignal): Promise<Response>;
}

interface Pending<Response> {
  finish(
    result:
      | { value: Response }
      | { error: RemoteModelFailureCode; failure?: RemoteModelFailureDetails },
  ): void;
}

interface Route<Request, Response> {
  sourceServerId: string;
  models: ReadonlySet<string>;
  transport: RemoteModelTransport<Request>;
  lifetime: AbortController;
  pending: Map<string, Pending<Response>>;
}

function authorized(transport: { isAuthorized(): boolean }): boolean {
  try {
    return transport.isAuthorized();
  } catch {
    return false;
  }
}

const modelKey = (provider: string, model: string) => JSON.stringify([provider, model]);

/**
 * Host-owned, connection-scoped inference routing. No sockets, credentials or filesystem
 * authority live here. A binding pins one admitted connection: disappearance never
 * switches an existing session to another connection, provider or computer.
 *
 * The session boundary must validate wire payloads and register only after admission.
 * Replies enter through a registration-specific closure, never a global request map.
 */
export class RemoteModelBroker<Request, Response> {
  private readonly routes = new Set<Route<Request, Response>>();
  private readonly timeoutMs: number;
  private readonly maxPendingPerRoute: number;
  private closed = false;

  constructor(options: { timeoutMs?: number; maxPendingPerRoute?: number } = {}) {
    this.timeoutMs = options.timeoutMs ?? 180_000;
    this.maxPendingPerRoute = options.maxPendingPerRoute ?? 8;
    if (!Number.isSafeInteger(this.timeoutMs) || this.timeoutMs < 1 || this.timeoutMs > 300_000)
      throw new RangeError("Invalid remote completion timeout");
    if (
      !Number.isSafeInteger(this.maxPendingPerRoute) ||
      this.maxPendingPerRoute < 1 ||
      this.maxPendingPerRoute > 32
    )
      throw new RangeError("Invalid remote completion capacity");
  }

  register(
    sourceServerId: string,
    models: readonly { provider: string; model: string }[],
    transport: RemoteModelTransport<Request>,
  ) {
    if (this.closed) throw new RemoteModelError("REMOTE_MODEL_OFFLINE");
    if (!authorized(transport)) throw new RemoteModelError("REMOTE_MODEL_DENIED");
    if (!sourceServerId || models.length === 0 || models.length > 32)
      throw new RemoteModelError("REMOTE_MODEL_DENIED");
    if (this.routes.size >= 32) throw new RemoteModelError("REMOTE_MODEL_BUSY");
    const route: Route<Request, Response> = {
      sourceServerId,
      models: new Set(models.map((model) => modelKey(model.provider, model.model))),
      transport,
      lifetime: new AbortController(),
      pending: new Map(),
    };
    this.routes.add(route);
    return {
      /** Reject unknown, duplicate, canceled and other connections' replies. */
      receive: (
        requestId: string,
        result:
          | { value: Response }
          | { error: RemoteModelFailureCode; failure?: RemoteModelFailureDetails },
      ): boolean => {
        const pending = route.pending.get(requestId);
        if (!pending || route.lifetime.signal.aborted) return false;
        if (!authorized(transport)) {
          this.retire(route, "REMOTE_MODEL_DENIED");
          return false;
        }
        pending.finish(result);
        return true;
      },
      dispose: () => this.retire(route, "REMOTE_MODEL_OFFLINE"),
    };
  }

  isAvailable(model: RemoteModelRef): boolean {
    return this.findRoute(model) !== undefined;
  }

  bind(model: RemoteModelRef): RemoteModelBinding<Request, Response> {
    const route = this.findRoute(model);
    if (!route) throw new RemoteModelError("REMOTE_MODEL_OFFLINE");
    // Detach identity from a caller-owned mutable config object.
    const selected = { ...model };
    return {
      signal: route.lifetime.signal,
      assertActive: () => this.assertActive(route),
      complete: (input, signal) => this.request(route, selected, input, signal),
    };
  }

  close(): void {
    this.closed = true;
    for (const route of this.routes) this.retire(route, "REMOTE_MODEL_OFFLINE");
  }

  private findRoute(model: RemoteModelRef): Route<Request, Response> | undefined {
    for (const route of this.routes) {
      if (!authorized(route.transport)) {
        this.retire(route, "REMOTE_MODEL_DENIED");
        continue;
      }
      if (
        route.sourceServerId === model.sourceServerId &&
        route.models.has(modelKey(model.provider, model.model))
      )
        return route;
    }
    return undefined;
  }

  private assertActive(route: Route<Request, Response>): void {
    if (route.lifetime.signal.aborted) throw new RemoteModelError("REMOTE_MODEL_OFFLINE");
    if (!authorized(route.transport)) {
      this.retire(route, "REMOTE_MODEL_DENIED");
      throw new RemoteModelError("REMOTE_MODEL_DENIED");
    }
  }

  private retire(route: Route<Request, Response>, code: RemoteModelFailureCode): void {
    if (route.lifetime.signal.aborted) return;
    this.routes.delete(route);
    route.lifetime.abort();
    for (const [requestId, pending] of route.pending) {
      pending.finish({ error: code });
      this.cancelTransport(route, requestId);
    }
  }

  private cancelTransport(route: Route<Request, Response>, requestId: string): void {
    try {
      route.transport.cancel(requestId);
    } catch {
      // Local retirement is authoritative even if the disconnected transport throws.
    }
  }

  private async request(
    route: Route<Request, Response>,
    model: RemoteModelRef,
    input: Request,
    signal?: AbortSignal,
  ): Promise<Response> {
    this.assertActive(route);
    if (signal?.aborted) throw new RemoteModelError("REMOTE_MODEL_CANCELED");
    if (route.pending.size >= this.maxPendingPerRoute)
      throw new RemoteModelError("REMOTE_MODEL_BUSY");
    const requestId = randomUUID();
    return new Promise<Response>((resolve, reject) => {
      let settled = false;
      const finish: Pending<Response>["finish"] = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        route.pending.delete(requestId);
        if ("error" in result) reject(new RemoteModelError(result.error, result.failure));
        else resolve(result.value);
      };
      const abort = () => {
        finish({ error: "REMOTE_MODEL_CANCELED" });
        this.cancelTransport(route, requestId);
      };
      const timer = setTimeout(() => {
        finish({ error: "REMOTE_MODEL_TIMEOUT" });
        this.cancelTransport(route, requestId);
      }, this.timeoutMs);
      route.pending.set(requestId, { finish });
      signal?.addEventListener("abort", abort, { once: true });
      try {
        route.transport.send({ requestId, model: { ...model }, input });
      } catch {
        // A transport exception may contain credentials or content. Never forward it.
        finish({ error: "REMOTE_MODEL_FAILED" });
        this.cancelTransport(route, requestId);
      }
    });
  }
}
