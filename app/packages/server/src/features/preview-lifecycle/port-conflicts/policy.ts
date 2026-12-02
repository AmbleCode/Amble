import { randomBytes } from "node:crypto";
import {
  inspectPortListener,
  stopPortListener,
  type InspectPortOptions,
  type PortListener,
} from "./inspect.js";

export const PORT_CONFLICT_CODES = {
  unavailable: "NET_PORT_UNAVAILABLE",
} as const;

export class PortConflictError extends Error {
  readonly code = PORT_CONFLICT_CODES.unavailable;
  constructor(message: string) {
    super(message);
    this.name = "PortConflictError";
  }
}

export interface ManagedPortOwner {
  identity: object;
  name: string;
  stop(): Promise<void>;
}

export interface PortConflict {
  port: number;
  message: string;
  app?: string;
  token?: string;
}

interface Approval {
  actor: string;
  port: number;
  expires: number;
  managed?: ManagedPortOwner;
  listener?: PortListener;
}

export interface PortConflictPolicyOptions {
  /** Host permission check; the host maps this to the existing `daemon.manage` grant. */
  canManage(actor: string): boolean;
  managed(port: number): ManagedPortOwner | undefined;
  inspect?: typeof inspectPortListener;
  stop?: (port: number, expected: PortListener) => Promise<void>;
  inspectorOptions?: InspectPortOptions;
  now?: () => number;
}

function denied(
  message = "The port owner changed or permission expired. Try starting the app again.",
): never {
  throw new PortConflictError(message);
}

/**
 * One-use, expiring, actor-bound approval tokens for stopping a conflicting
 * process. A token is issued only after a fresh inspection proves the owner is
 * stoppable, and resolution re-inspects and compares identity so a reused PID
 * or a changed listener cannot be killed.
 */
export class PortConflictPolicy {
  private readonly approvals = new Map<string, Approval>();

  constructor(private readonly options: PortConflictPolicyOptions) {}

  private now(): number {
    return this.options.now?.() ?? Date.now();
  }

  private inspect(port: number): Promise<PortListener | undefined> {
    return (this.options.inspect ?? inspectPortListener)(port, this.options.inspectorOptions);
  }

  private stop(port: number, expected: PortListener): Promise<void> {
    return this.options.stop
      ? this.options.stop(port, expected)
      : stopPortListener(port, expected, this.options.inspectorOptions);
  }

  async describe(port: number, actor: string): Promise<PortConflict> {
    if (!this.options.canManage(actor))
      return {
        port,
        message:
          "This app cannot start because its port is in use. Contact the app owner to free the port.",
      };
    const managed = this.options.managed(port);
    const listener = managed ? undefined : await this.inspect(port);
    const app = managed?.name ?? listener?.name ?? "Another app";
    for (const [key, value] of this.approvals)
      if (value.expires <= this.now()) this.approvals.delete(key);
    const canStop = !!managed || listener?.canStop;
    const token = canStop ? randomBytes(24).toString("hex") : undefined;
    if (token) {
      while (this.approvals.size >= 128) this.approvals.delete(this.approvals.keys().next().value!);
      this.approvals.set(token, { actor, port, managed, listener, expires: this.now() + 60000 });
    }
    return {
      port,
      app,
      ...(token ? { token } : {}),
      message: token
        ? `${app} is using port ${port}. Stop it to start this app? This will disconnect anyone using ${app}.`
        : `${app} is using port ${port}. Close it on the server, then retry. Amble cannot safely stop it automatically.`,
    };
  }

  async resolve(token: unknown, actor: string): Promise<void> {
    if (typeof token !== "string" || !this.options.canManage(actor))
      denied(
        "Only the server owner or an approved developer can stop a conflicting app. Contact the app owner.",
      );
    const approval = this.approvals.get(token);
    if (!approval || approval.actor !== actor || approval.expires <= this.now()) denied();
    this.approvals.delete(token); // One use, including failures and concurrent retries.
    if (approval.managed) {
      const current = this.options.managed(approval.port);
      if (current?.identity !== approval.managed.identity) denied();
      await current.stop();
    } else if (approval.listener) {
      const current = await this.inspect(approval.port);
      if (
        !current?.canStop ||
        current.pid !== approval.listener.pid ||
        current.started !== approval.listener.started
      )
        denied();
      if (!this.options.canManage(actor)) denied();
      try {
        await this.stop(approval.port, current);
      } catch {
        denied("Could not stop the app on this port. Close it on the server, then retry.");
      }
    } else denied();
  }
}
