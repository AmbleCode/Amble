import { randomBytes } from "node:crypto";
import type { WebContents } from "electron";

type LocalRequest = (route: string, body: unknown) => Promise<unknown>;
type LifecycleReason =
  | "registration_started"
  | "registration_ready"
  | "registration_failed"
  | "registration_cancelled"
  | "renderer_stop"
  | "renderer_navigation"
  | "renderer_destroyed"
  | "renderer_process_gone"
  | "poll_failed"
  | "renderer_delivery_failed"
  | "response_forwarded"
  | "response_forward_failed"
  | "main_disposed"
  | "registration_replaced";
interface LifecycleLogger {
  info(message: string, fields: object): void;
}
type PollFailureClass =
  | "owner_unavailable"
  | "owner_denied"
  | "owner_timeout"
  | "renderer_delivery"
  | "other";

function pollFailureClass(error: unknown): PollFailureClass {
  if (!(error instanceof Error)) return "other";
  if (
    error.message === "CROSS_HOST_BRIDGE_UNAVAILABLE" ||
    error.message === "PREVIEW_LOCAL_OWNER_REQUIRED"
  )
    return "owner_unavailable";
  if (error.message === "PREVIEW_OWNER_REQUEST_DENIED") return "owner_denied";
  if (error.message === "PREVIEW_CONNECTION_TIMEOUT") return "owner_timeout";
  return "other";
}

/** Main owns the responder token; the renderer only receives bounded work items. */
export class DesktopCrossHostAgentBridge {
  private active: {
    sender: WebContents;
    token: string;
    generation: number;
    dispose: () => void;
  } | null = null;
  private generation = 0;
  private startEpoch = 0;
  private starting: Promise<void> | null = null;
  private startingSender: WebContents | null = null;

  constructor(
    private readonly request: LocalRequest,
    private readonly logger?: LifecycleLogger,
  ) {}

  private record(
    reason: LifecycleReason,
    sender: WebContents | null,
    fields: { requestId?: string; status?: string; errorClass?: PollFailureClass } = {},
  ): void {
    try {
      this.logger?.info("[cross-host-agent-bridge] lifecycle", {
        reason,
        senderId: sender?.id ?? null,
        generation: this.generation,
        mainPid: process.pid,
        ...fields,
      });
    } catch {
      // Diagnostics cannot change responder ownership or request outcomes.
    }
  }

  async start(sender: WebContents): Promise<void> {
    if (this.active?.sender === sender) return;
    while (this.starting) {
      await this.starting.catch(() => {});
      if (this.active && !this.active.sender.isDestroyed()) return;
    }
    // A second window may mount the same renderer bootstrap. Keep one stable
    // trusted responder until its window navigates, exits or explicitly stops.
    if (this.active && !this.active.sender.isDestroyed()) return;
    const starting = this.startOne(sender, ++this.startEpoch);
    this.starting = starting;
    this.startingSender = sender;
    try {
      await starting;
    } finally {
      if (this.starting === starting) {
        this.starting = null;
        this.startingSender = null;
      }
    }
  }

  private async startOne(sender: WebContents, epoch: number): Promise<void> {
    await this.closeActive("registration_replaced");
    if (sender.isDestroyed() || this.startEpoch !== epoch) return;
    const token = randomBytes(32).toString("hex");
    const generation = ++this.generation;
    this.record("registration_started", sender);
    try {
      await this.request("/register", { token });
    } catch (error) {
      this.record("registration_failed", sender);
      throw error;
    }
    if (sender.isDestroyed() || this.startEpoch !== epoch || this.generation !== generation) {
      await this.request("/unregister", { token }).catch(() => {});
      this.record("registration_cancelled", sender);
      return;
    }
    const onGone = (reason: LifecycleReason) => {
      void this.closeFor(sender, generation, reason);
    };
    const onDestroyed = () => onGone("renderer_destroyed");
    const onNavigation = (details: { isMainFrame: boolean; isSameDocument: boolean }) => {
      // In-page routing and child frames keep the trusted renderer document alive.
      if (details.isMainFrame && !details.isSameDocument) onGone("renderer_navigation");
    };
    const onProcessGone = () => onGone("renderer_process_gone");
    sender.on("destroyed", onDestroyed);
    sender.on("did-start-navigation", onNavigation);
    sender.on("render-process-gone", onProcessGone);
    this.active = {
      sender,
      token,
      generation,
      dispose: () => {
        sender.removeListener("destroyed", onDestroyed);
        sender.removeListener("did-start-navigation", onNavigation);
        sender.removeListener("render-process-gone", onProcessGone);
      },
    };
    this.record("registration_ready", sender);
    void this.poll(sender, token, generation);
  }

  async respond(sender: WebContents, input: unknown): Promise<void> {
    const active = this.active;
    if (!active || active.sender !== sender || sender.isDestroyed())
      throw new Error("CROSS_HOST_RESPONDER_DENIED");
    // The wire schema is needed only for a response, not daemon management
    // startup. Recheck the responder after loading it across the async boundary.
    const { CrossHostAgentResultSchema } =
      await import("@getpaseo/protocol/cross-host-agent-bridge");
    if (this.active !== active || sender.isDestroyed())
      throw new Error("CROSS_HOST_RESPONDER_DENIED");
    const result = CrossHostAgentResultSchema.parse(input);
    try {
      await this.request("/respond", { token: active.token, result });
      this.record("response_forwarded", sender, {
        requestId: result.requestId,
        status: result.status,
      });
    } catch (error) {
      this.record("response_forward_failed", sender, {
        requestId: result.requestId,
        status: result.status,
        errorClass: pollFailureClass(error),
      });
      throw error;
    }
  }

  async authorize(sender: WebContents, requestId: string): Promise<boolean> {
    return (await this.authorization(sender, requestId)).allowed;
  }

  async authorization(
    sender: WebContents,
    requestId: string,
  ): Promise<{
    allowed: boolean;
    callerRole?: "owner" | "developer" | "granted";
  }> {
    const active = this.active;
    if (!active || active.sender !== sender || sender.isDestroyed())
      throw new Error("CROSS_HOST_RESPONDER_DENIED");
    const response = (await this.request("/authorize", { token: active.token, requestId })) as {
      allowed?: unknown;
      callerRole?: unknown;
    };
    if (this.active !== active || response.allowed !== true) return { allowed: false };
    if (
      response.callerRole === "owner" ||
      response.callerRole === "developer" ||
      response.callerRole === "granted"
    )
      return { allowed: true, callerRole: response.callerRole };
    // Legacy local daemons only return a boolean and require explicit grants.
    return response.callerRole === undefined
      ? { allowed: true, callerRole: "granted" }
      : { allowed: false };
  }

  async stop(sender: WebContents): Promise<void> {
    if (this.startingSender === sender) {
      this.startEpoch++;
      this.generation++;
    }
    if (this.active?.sender === sender) await this.close("renderer_stop");
  }

  async close(
    reason: LifecycleReason = "main_disposed",
    fields: { errorClass?: PollFailureClass } = {},
  ): Promise<void> {
    this.startEpoch++;
    await this.closeActive(reason, fields);
  }

  private async closeActive(
    reason: LifecycleReason = "main_disposed",
    fields: { errorClass?: PollFailureClass } = {},
  ): Promise<void> {
    this.generation++;
    const active = this.active;
    if (!active) return;
    this.active = null;
    active.dispose();
    this.record(reason, active.sender, fields);
    try {
      await this.request("/unregister", { token: active.token });
    } catch {
      /* A stopped daemon has already lost the in-memory binding. */
    }
  }

  private async closeFor(
    sender: WebContents,
    generation: number,
    reason: LifecycleReason,
  ): Promise<void> {
    if (this.active?.sender === sender && this.active.generation === generation)
      await this.close(reason);
  }

  private async poll(sender: WebContents, token: string, generation: number): Promise<void> {
    while (this.active?.generation === generation && !sender.isDestroyed()) {
      let delivering = false;
      try {
        const response = (await this.request("/poll", { token })) as { request?: unknown };
        if (this.active?.generation !== generation || sender.isDestroyed()) break;
        if (response.request) {
          delivering = true;
          sender.send("paseo:event:cross-host-agent", response.request);
        }
      } catch (error) {
        if (this.active?.generation === generation)
          await this.close(delivering ? "renderer_delivery_failed" : "poll_failed", {
            errorClass: delivering ? "renderer_delivery" : pollFailureClass(error),
          });
        break;
      }
    }
  }
}
