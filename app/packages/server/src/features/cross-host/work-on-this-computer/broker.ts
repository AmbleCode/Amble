// Work on this computer (#16): the host routes typed file and command requests to the
// laptop's desktop app over the connection that app already holds, and resolves each
// request with the laptop's answer or an explicit outcome unknown.
import { randomUUID } from "node:crypto";
import {
  CROSS_HOST_COMPUTER_CLASSES,
  CrossHostComputerResultSchema,
  crossHostComputerClassFor,
  type CrossHostComputerClass,
  type CrossHostComputerOperation,
  type CrossHostComputerResult,
} from "@getpaseo/protocol/cross-host-computer";

export type CrossHostComputerErrorCode = "unavailable" | "outcome_unknown" | "busy" | "timeout";

export class CrossHostComputerError extends Error {
  constructor(
    readonly code: CrossHostComputerErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CrossHostComputerError";
  }
}

export interface CrossHostComputerTransport {
  subscriptionId: string;
  computerId: string;
  label: string;
  /** The desktop app asks every time for an agent that is not the owner's own. */
  asksForOthers?: boolean;
  sendExecute(input: {
    ownerAgent: boolean;
    operationId: string;
    request: CrossHostComputerOperation;
    class: CrossHostComputerClass;
    agentId?: string;
  }): void;
  sendCancel(operationId: string): void;
}

interface Pending {
  resolve(result: CrossHostComputerResult): void;
  reject(error: CrossHostComputerError): void;
  timer: ReturnType<typeof setTimeout>;
}

interface Registration {
  transport: CrossHostComputerTransport;
  sequence: number;
  pending: Map<string, Pending>;
  disposed: boolean;
}

export interface CrossHostComputerBrokerOptions {
  /** How long one request may wait for the laptop, including its approval. */
  timeoutMs?: number;
  maxPendingPerComputer?: number;
}

export interface WorkComputerListing {
  computerId: string;
  label: string;
  classes: readonly CrossHostComputerClass[];
}

/** Host-owned, connection-scoped routing to laptops that offered to work. */
export class CrossHostComputerBroker {
  private readonly registrations = new Map<string, Registration>();
  private sequence = 0;
  private readonly timeoutMs: number;
  private readonly maxPendingPerComputer: number;

  constructor(options: CrossHostComputerBrokerOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 12 * 60 * 1000;
    this.maxPendingPerComputer = options.maxPendingPerComputer ?? 16;
  }

  register(transport: CrossHostComputerTransport, ownerSignal: AbortSignal) {
    const registration: Registration = {
      transport,
      sequence: ++this.sequence,
      pending: new Map(),
      disposed: false,
    };
    // A fresh registration for the same connection replaces an older one.
    const prior = this.registrations.get(transport.subscriptionId);
    if (prior) this.disposeRegistration(prior);
    this.registrations.set(transport.subscriptionId, registration);
    const dispose = () => this.disposeRegistration(registration);
    if (ownerSignal.aborted) dispose();
    else ownerSignal.addEventListener("abort", dispose, { once: true });
    return {
      receive: (operationId: string, result: CrossHostComputerResult): boolean => {
        if (registration.disposed) return false;
        const parsed = CrossHostComputerResultSchema.safeParse(result);
        if (!parsed.success) return false;
        const pending = registration.pending.get(operationId);
        if (!pending) return false;
        clearTimeout(pending.timer);
        registration.pending.delete(operationId);
        pending.resolve(parsed.data);
        return true;
      },
      dispose,
    };
  }

  private disposeRegistration(registration: Registration): void {
    if (registration.disposed) return;
    registration.disposed = true;
    if (this.registrations.get(registration.transport.subscriptionId) === registration) {
      this.registrations.delete(registration.transport.subscriptionId);
    }
    for (const pending of registration.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(
        new CrossHostComputerError(
          "outcome_unknown",
          "The connection to that computer closed before the request finished; the outcome is unknown.",
        ),
      );
    }
    registration.pending.clear();
  }

  receiveReply(
    subscriptionId: string,
    operationId: string,
    result: CrossHostComputerResult,
  ): boolean {
    const registration = this.registrations.get(subscriptionId);
    if (!registration) return false;
    return this.receiveOn(registration, operationId, result);
  }

  private receiveOn(
    registration: Registration,
    operationId: string,
    result: CrossHostComputerResult,
  ): boolean {
    if (registration.disposed) return false;
    const parsed = CrossHostComputerResultSchema.safeParse(result);
    if (!parsed.success) return false;
    const pending = registration.pending.get(operationId);
    if (!pending) return false;
    clearTimeout(pending.timer);
    registration.pending.delete(operationId);
    pending.resolve(parsed.data);
    return true;
  }

  listComputers(): WorkComputerListing[] {
    const seen = new Set<string>();
    const computers: WorkComputerListing[] = [];
    const ordered = [...this.registrations.values()].sort((a, b) => b.sequence - a.sequence);
    for (const registration of ordered) {
      if (registration.disposed) continue;
      const { computerId, label } = registration.transport;
      if (seen.has(computerId)) continue;
      seen.add(computerId);
      computers.push({ computerId, label, classes: CROSS_HOST_COMPUTER_CLASSES });
    }
    return computers;
  }

  /** Oldest active registration for this computer is not used; the newest connection wins. */
  private findRegistration(computerId: string): Registration | null {
    const ordered = [...this.registrations.values()].sort((a, b) => b.sequence - a.sequence);
    return ordered.find((entry) => entry.transport.computerId === computerId) ?? null;
  }

  async execute(
    computerId: string,
    request: CrossHostComputerOperation,
    options: { agentId?: string; signal?: AbortSignal; ownerAgent?: boolean } = {},
  ): Promise<{ result: CrossHostComputerResult; label: string }> {
    const registration = this.findRegistration(computerId);
    if (!registration) {
      throw new CrossHostComputerError(
        "unavailable",
        "No computer with that id is offering to work on this computer right now.",
      );
    }
    if (options.signal?.aborted) {
      throw new CrossHostComputerError(
        "unavailable",
        "The request was canceled before it was sent.",
      );
    }
    const ownerAgent = options.ownerAgent !== false;
    // An older desktop app would apply its saved permissions to anyone's agent.
    if (!ownerAgent && !registration.transport.asksForOthers) {
      throw new CrossHostComputerError(
        "unavailable",
        "This chat is driven by someone other than the owner. Update Amble on that computer so it can ask before each request; nothing was run.",
      );
    }
    if (registration.pending.size >= this.maxPendingPerComputer) {
      throw new CrossHostComputerError(
        "busy",
        "That computer is already handling as many requests as it can; wait for one to finish.",
      );
    }
    const operationId = randomUUID();
    const klass = crossHostComputerClassFor(request);
    return await new Promise((resolve, reject) => {
      const cleanup = () => {
        options.signal?.removeEventListener("abort", onAbort);
      };
      const pending: Pending = {
        resolve: (result) => {
          cleanup();
          resolve({ result, label: registration.transport.label });
        },
        reject: (error) => {
          cleanup();
          reject(error);
        },
        timer: setTimeout(() => {
          if (!registration.pending.delete(operationId)) return;
          try {
            registration.transport.sendCancel(operationId);
          } catch {
            // The connection is already gone.
          }
          pending.reject(
            new CrossHostComputerError(
              "timeout",
              "That computer did not answer in time; the outcome is unknown.",
            ),
          );
        }, this.timeoutMs),
      };
      const onAbort = () => {
        if (!registration.pending.delete(operationId)) return;
        clearTimeout(pending.timer);
        try {
          registration.transport.sendCancel(operationId);
        } catch {
          // The connection is already gone.
        }
        pending.reject(
          new CrossHostComputerError(
            "outcome_unknown",
            "Stopped waiting for that computer; the outcome is unknown.",
          ),
        );
      };
      registration.pending.set(operationId, pending);
      options.signal?.addEventListener("abort", onAbort, { once: true });
      try {
        registration.transport.sendExecute({
          operationId,
          request,
          class: klass,
          ownerAgent,
          ...(options.agentId ? { agentId: options.agentId } : {}),
        });
      } catch {
        registration.pending.delete(operationId);
        clearTimeout(pending.timer);
        cleanup();
        reject(
          new CrossHostComputerError(
            "unavailable",
            "That computer could not be reached; nothing was run.",
          ),
        );
      }
    });
  }

  close(): void {
    for (const registration of Array.from(this.registrations.values())) {
      this.disposeRegistration(registration);
    }
  }
}
