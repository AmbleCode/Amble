import type pino from "pino";
import { e2eeDiagnosticReason } from "@getpaseo/relay/e2ee";

export type ConnectionClientClass = "probe" | "client" | "unknown";
export function connectionClientClass(id?: string): ConnectionClientClass {
  // IDs are operational labels only, never authentication or admission evidence.
  if (id?.startsWith("cid_probe_")) return "probe";
  return id?.startsWith("cid_") ? "client" : "unknown";
}

export function connectionFailureReason(error: unknown, handshaking = false): string {
  const reason = e2eeDiagnosticReason(error);
  if (reason !== "protocol_error") return reason;
  if (error instanceof Error && /not open|CLOSING|OWNER_CONNECTION_FAILED/.test(error.message))
    return handshaking ? "closed_during_handshake" : "transport_failure";
  return handshaking ? "handshake_mismatch" : "protocol_error";
}

/** One limiter per server/controller, shared across reconnects and child loggers. */
export class ConnectionDiagnostics {
  private readonly repeats = new Map<string, { at: number; suppressed: number }>();
  constructor(
    private readonly now: () => number = () => performance.now(),
    private readonly intervalMs = 60_000,
  ) {}

  log(
    logger: pino.Logger,
    level: "info" | "warn" | "error",
    event: string,
    reason: string,
    clientClass: ConnectionClientClass,
    fields: Record<string, unknown> = {},
  ): void {
    // Diagnostics must never interrupt transport/error cleanup, including logger failures.
    try {
      const key = `${event}/${reason}/${clientClass}`;
      let now: number;
      try {
        now = this.now();
      } catch {
        logger[level]({ ...fields, reason, clientClass, suppressedCount: 0 }, event);
        return;
      }
      const previous = this.repeats.get(key);
      if (previous && now - previous.at < this.intervalMs) {
        previous.suppressed++;
        return;
      }
      // Defensive bound for future callers; current keys are fixed event/reason/class values.
      if (!previous && this.repeats.size >= 128)
        this.repeats.delete(this.repeats.keys().next().value!);
      this.repeats.set(key, { at: now, suppressed: 0 });
      logger[level](
        { ...fields, reason, clientClass, suppressedCount: previous?.suppressed ?? 0 },
        event,
      );
    } catch {
      /* Transport behavior is independent of diagnostic sinks. */
    }
  }
}
