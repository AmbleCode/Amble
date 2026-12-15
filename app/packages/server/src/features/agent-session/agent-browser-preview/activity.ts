import type {
  BrowserToolsBroker,
  BrowserToolsExecuteInput,
} from "../../../server/browser-tools/broker.js";
import {
  browserToolsFailure,
  type BrowserToolsResponsePayload,
} from "../../../server/browser-tools/errors.js";

/** How long after its last browser action an agent still counts as driving the browser. */
export const AGENT_BROWSER_IDLE_MS = 30_000;
const FRAME_TIMEOUT_MS = 5_000;
const MAX_BASE64 = Math.ceil((4 * 1024 * 1024 * 4) / 3);
/** A person's own view and input travel through the same broker; they are not the agent driving. */
const NOT_DRIVING = new Set<string>(["live_frame", "live_input"]);
/** Reading the tab list or the view targets touches no page, so a held tab does not block it. */
const PAGE_FREE = new Set<string>([
  "list_tabs",
  "list_hosts",
  "list_view_targets",
  "list_workflow_targets",
  "logs",
]);
/** Commands that only look. A fresh one after hand-back lets the agent act again. */
const OBSERVE = new Set<string>(["snapshot", "screenshot"]);

export interface AgentBrowserPreview {
  browserId: string;
  workspaceId: string;
}

export interface AgentBrowserView {
  preview: AgentBrowserPreview | null;
  frame: {
    frameId: number;
    dataBase64: string;
    mimeType: "image/jpeg" | "image/png";
    width: number;
    height: number;
  } | null;
  /** Set while the desktop withholds pixels because a secret field has focus. */
  paused: "secret" | null;
  control?: AgentBrowserControl;
}

/** Who controls the tab. `resumeSnapshotRequired` holds after hand-back until the agent looks again. */
export interface AgentBrowserControl {
  holder: "agent" | "human";
  resumeSnapshotRequired: boolean;
}

interface Hold {
  browserId: string;
  workspaceId: string;
  heldBy: string;
  /** Rises on every take and hand-back; an action that spans a change is stale. */
  epoch: number;
  holder: "human" | "agent";
  resumeSnapshotRequired: boolean;
}

export interface AgentBrowserActivityDeps {
  broker: Pick<BrowserToolsBroker, "execute">;
  /** The agent's current turn, or null when it is not working. */
  turnId(agentId: string): string | null;
  now?: () => number;
}

interface Entry extends AgentBrowserPreview {
  turnId: string;
  lastSuccessAt: number | null;
  inFlight: number;
}

const NOTHING: AgentBrowserView = { preview: null, frame: null, paused: null };

export class AgentBrowserControlError extends Error {
  code: "NO_TAB" | "NOT_HELD" = "NO_TAB";
}

function controlError(code: "NO_TAB" | "NOT_HELD"): AgentBrowserControlError {
  const error = new AgentBrowserControlError(code);
  error.code = code;
  return error;
}

function browserIdOf(value: unknown): string | null {
  if (!value || typeof value !== "object" || !("browserId" in value)) return null;
  return typeof value.browserId === "string" ? value.browserId : null;
}

/**
 * Notes which tab each agent is driving by watching the one browser tools broker that `browser_*`
 * tools and Bot computer actions both pass through (ADR-0362). Frames come from the broker's
 * existing secret-safe `live_frame` command. Nothing is stored.
 */
export class AgentBrowserActivity {
  private readonly entries = new Map<string, Entry>();
  /** Per agent, in memory: a restart gives the tab back, and the agent must look again first. */
  private readonly holds = new Map<string, Hold>();
  private readonly execute: BrowserToolsBroker["execute"];
  private readonly now: () => number;
  private frameId = 0;

  constructor(private readonly deps: AgentBrowserActivityDeps) {
    this.now = deps.now ?? Date.now;
    const original = deps.broker.execute;
    this.execute = (input) => original.call(deps.broker, input);
    deps.broker.execute = (input) => this.observe(input);
  }

  current(agentId: string): AgentBrowserPreview | null {
    const hold = this.holds.get(agentId);
    if (hold?.holder === "human")
      return { browserId: hold.browserId, workspaceId: hold.workspaceId };
    const entry = this.entries.get(agentId);
    if (!entry) return null;
    if (this.deps.turnId(agentId) !== entry.turnId) {
      this.entries.delete(agentId);
      return null;
    }
    const recent =
      entry.lastSuccessAt !== null && this.now() - entry.lastSuccessAt < AGENT_BROWSER_IDLE_MS;
    if (entry.inFlight === 0 && !recent) return null;
    return { browserId: entry.browserId, workspaceId: entry.workspaceId };
  }

  /** Who controls the tab this agent is using, or undefined when nobody has taken it. */
  control(agentId: string): AgentBrowserControl | undefined {
    const hold = this.holds.get(agentId);
    if (!hold) return undefined;
    return { holder: hold.holder, resumeSnapshotRequired: hold.resumeSnapshotRequired };
  }

  /** A person takes the tab the agent is using. The agent's next action is refused, not queued. */
  take(agentId: string, principalId: string): AgentBrowserControl {
    const existing = this.holds.get(agentId);
    if (existing?.holder === "human") return this.control(agentId)!;
    const preview = this.current(agentId);
    if (!preview) throw controlError("NO_TAB");
    this.holds.set(agentId, {
      ...preview,
      heldBy: principalId,
      epoch: (existing?.epoch ?? 0) + 1,
      holder: "human",
      resumeSnapshotRequired: true,
    });
    return this.control(agentId)!;
  }

  /** The person hands the tab back. The agent must take a fresh snapshot; it never resumes alone. */
  handBack(agentId: string): AgentBrowserControl {
    const hold = this.holds.get(agentId);
    if (!hold || hold.holder !== "human") throw controlError("NOT_HELD");
    hold.holder = "agent";
    hold.epoch += 1;
    hold.resumeSnapshotRequired = true;
    return this.control(agentId)!;
  }

  /** Refuses at once when a person holds the tab or the agent has not looked since hand-back. */
  private gate(input: BrowserToolsExecuteInput): BrowserToolsResponsePayload | null {
    const { agentId } = input;
    const hold = agentId ? this.holds.get(agentId) : undefined;
    if (!hold || PAGE_FREE.has(input.command.command) || NOT_DRIVING.has(input.command.command))
      return null;
    const target = browserIdOf("args" in input.command ? input.command.args : null);
    if (target && target !== hold.browserId) return null;
    const refuse = (message: string) =>
      browserToolsFailure({
        requestId: input.requestId ?? "agent-browser-held",
        code: "browser_denied",
        message,
      });
    if (hold.holder === "human")
      return refuse(
        "A person has taken control of this browser tab. Wait for them to hand it back; do not retry.",
      );
    if (hold.resumeSnapshotRequired && !OBSERVE.has(input.command.command))
      return refuse("A person changed the page. Take a fresh snapshot before acting.");
    return null;
  }

  async view(agentId: string): Promise<AgentBrowserView> {
    const preview = this.current(agentId);
    if (!preview) return NOTHING;
    const result = await this.execute({
      agentId,
      workspaceId: preview.workspaceId,
      timeoutMs: FRAME_TIMEOUT_MS,
      command: { command: "live_frame", args: { browserId: preview.browserId } },
    });
    // The turn may have ended, or the agent moved to another tab, while the frame was produced.
    if (this.current(agentId)?.browserId !== preview.browserId) return NOTHING;
    const control = this.control(agentId);
    const withControl = control ? { control } : {};
    if (!result.ok || result.result.command !== "live_frame")
      return { preview, frame: null, paused: null, ...withControl };
    const shot = result.result;
    if (shot.paused) return { preview, frame: null, paused: "secret", ...withControl };
    if (!shot.dataBase64 || shot.dataBase64.length > MAX_BASE64)
      return { preview, frame: null, paused: null, ...withControl };
    this.frameId += 1;
    return {
      preview,
      paused: null,
      ...withControl,
      frame: {
        frameId: this.frameId,
        dataBase64: shot.dataBase64,
        mimeType: shot.mimeType,
        width: Math.max(1, shot.width),
        height: Math.max(1, shot.height),
      },
    };
  }

  private async observe(input: BrowserToolsExecuteInput): Promise<BrowserToolsResponsePayload> {
    const { agentId, workspaceId } = input;
    const command = input.command.command;
    const refused = this.gate(input);
    if (refused) return refused;
    const turnId = agentId ? this.deps.turnId(agentId) : null;
    if (!agentId || !workspaceId || !turnId || NOT_DRIVING.has(command)) return this.guarded(input);

    const target = browserIdOf("args" in input.command ? input.command.args : null);
    const running = target ? this.entry(agentId, { browserId: target, workspaceId, turnId }) : null;
    if (running) running.inFlight += 1;
    let result: BrowserToolsResponsePayload | null = null;
    try {
      result = await this.guarded(input);
      return result;
    } finally {
      if (running) running.inFlight -= 1;
      if (result?.ok) {
        const browserId = target ?? browserIdOf(result.result);
        if (browserId && command === "close_tab") {
          if (this.entries.get(agentId)?.browserId === browserId) this.entries.delete(agentId);
        } else if (browserId) {
          this.entry(agentId, { browserId, workspaceId, turnId }).lastSuccessAt = this.now();
        }
      }
    }
  }

  /** An action admitted before a take is dropped, captures too: a person may have typed meanwhile. */
  private async guarded(input: BrowserToolsExecuteInput): Promise<BrowserToolsResponsePayload> {
    const { agentId } = input;
    const name = input.command.command;
    if (!agentId || PAGE_FREE.has(name) || NOT_DRIVING.has(name)) return this.execute(input);
    const epoch = this.holds.get(agentId)?.epoch ?? 0;
    const result = await this.execute(input);
    const hold = this.holds.get(agentId);
    if (!hold) return result;
    const target = browserIdOf("args" in input.command ? input.command.args : null);
    if (target && target !== hold.browserId) return result;
    if (result.ok && input.command.command === "close_tab") this.holds.delete(agentId);
    if (hold.epoch !== epoch)
      return browserToolsFailure({
        requestId: input.requestId ?? "agent-browser-held",
        code: "browser_denied",
        message:
          "A person took control while this action was running, so its result was discarded. Take a fresh snapshot before acting.",
      });
    if (result.ok && OBSERVE.has(input.command.command)) hold.resumeSnapshotRequired = false;
    return result;
  }

  private entry(agentId: string, next: AgentBrowserPreview & { turnId: string }): Entry {
    const found = this.entries.get(agentId);
    if (found && found.browserId === next.browserId && found.turnId === next.turnId) return found;
    const created = { ...next, lastSuccessAt: null, inFlight: 0 };
    this.entries.set(agentId, created);
    return created;
  }
}
