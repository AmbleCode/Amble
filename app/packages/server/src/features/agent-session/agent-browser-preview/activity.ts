import type {
  BrowserToolsBroker,
  BrowserToolsExecuteInput,
} from "../../../server/browser-tools/broker.js";
import type { BrowserToolsResponsePayload } from "../../../server/browser-tools/errors.js";

/** How long after its last browser action an agent still counts as driving the browser. */
export const AGENT_BROWSER_IDLE_MS = 30_000;
const FRAME_TIMEOUT_MS = 5_000;
const MAX_BASE64 = Math.ceil((4 * 1024 * 1024 * 4) / 3);
/** A person's own view and input travel through the same broker; they are not the agent driving. */
const NOT_DRIVING = new Set<string>(["live_frame", "live_input"]);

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

  /** When the agent last drove its current tab; now while a command is still running. */
  lastUsedAt(agentId: string): number | null {
    if (!this.current(agentId)) return null;
    const entry = this.entries.get(agentId);
    if (!entry) return null;
    return entry.inFlight > 0 ? this.now() : entry.lastSuccessAt;
  }

  /** The address of the tab the agent is driving, asked of the browser without counting as use. */
  async address(agentId: string): Promise<string | null> {
    const preview = this.current(agentId);
    if (!preview) return null;
    const result = await this.execute({
      agentId,
      workspaceId: preview.workspaceId,
      timeoutMs: FRAME_TIMEOUT_MS,
      command: { command: "list_tabs", args: {} },
    });
    if (!result.ok || result.result.command !== "list_tabs") return null;
    return result.result.tabs.find((tab) => tab.browserId === preview.browserId)?.url ?? null;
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
    if (!result.ok || result.result.command !== "live_frame")
      return { preview, frame: null, paused: null };
    const shot = result.result;
    if (shot.paused) return { preview, frame: null, paused: "secret" };
    if (!shot.dataBase64 || shot.dataBase64.length > MAX_BASE64)
      return { preview, frame: null, paused: null };
    this.frameId += 1;
    return {
      preview,
      paused: null,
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
    const turnId = agentId ? this.deps.turnId(agentId) : null;
    if (!agentId || !workspaceId || !turnId || NOT_DRIVING.has(command)) return this.execute(input);

    const target = browserIdOf("args" in input.command ? input.command.args : null);
    const running = target ? this.entry(agentId, { browserId: target, workspaceId, turnId }) : null;
    if (running) running.inFlight += 1;
    let result: BrowserToolsResponsePayload | null = null;
    try {
      result = await this.execute(input);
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

  private entry(agentId: string, next: AgentBrowserPreview & { turnId: string }): Entry {
    const found = this.entries.get(agentId);
    if (found && found.browserId === next.browserId && found.turnId === next.turnId) return found;
    const created = { ...next, lastSuccessAt: null, inFlight: 0 };
    this.entries.set(agentId, created);
    return created;
  }
}
