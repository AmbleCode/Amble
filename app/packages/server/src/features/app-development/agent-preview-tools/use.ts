// Which native preview each agent is driving, for the card above its chat. Behaviour follows the
// browser preview (ADR-0362), after OpenBot's live screen (CopilotKit, MIT): it lasts a short while
// past the last tool call and ends with the turn. Nothing is stored beyond memory.

/** How long after its last preview tool call an agent still counts as driving the preview. */
export const AGENT_PREVIEW_IDLE_MS = 30_000;
const MAX_FRAME_BYTES = 4 * 1024 * 1024;

export interface AgentPreviewFrame {
  id: string;
  dataBase64: string;
  mimeType: string;
  width: number;
  height: number;
}

export interface AgentPreviewInUse {
  preview: string;
  workspaceId: string;
  targetId: string;
  lastUsedAt: number;
  /** The agent's own latest screenshot of this preview; no capture is made for the card. */
  frame: AgentPreviewFrame | null;
}

export class AgentPreviewUse {
  private readonly entries = new Map<string, AgentPreviewInUse & { turnId: string }>();
  private frames = 0;

  constructor(
    private readonly turnId: (agentId: string) => string | null,
    private readonly now: () => number = Date.now,
  ) {}

  note(
    caller: { agentId: string; workspaceId: string },
    used: { preview: string; targetId: string },
  ): void {
    const turnId = this.turnId(caller.agentId);
    if (!turnId) return;
    const found = this.entries.get(caller.agentId);
    const same = found?.preview === used.preview && found.targetId === used.targetId;
    this.entries.set(caller.agentId, {
      ...used,
      workspaceId: caller.workspaceId,
      turnId,
      lastUsedAt: this.now(),
      frame: same ? found.frame : null,
    });
  }

  picture(
    agentId: string,
    preview: string,
    shot: { bytes: Uint8Array; width: number; height: number },
  ): void {
    const entry = this.entries.get(agentId);
    if (entry?.preview !== preview) return;
    this.frames += 1;
    entry.frame =
      shot.bytes.byteLength > MAX_FRAME_BYTES
        ? null
        : {
            id: `${this.now()}-${this.frames}`,
            dataBase64: Buffer.from(shot.bytes).toString("base64"),
            mimeType: "image/png",
            width: shot.width,
            height: shot.height,
          };
  }

  current(agentId: string): AgentPreviewInUse | null {
    const entry = this.entries.get(agentId);
    if (!entry) return null;
    if (
      this.turnId(agentId) !== entry.turnId ||
      this.now() - entry.lastUsedAt >= AGENT_PREVIEW_IDLE_MS
    ) {
      this.entries.delete(agentId);
      return null;
    }
    return entry;
  }

  forget(agentId: string, preview?: string): void {
    if (preview && this.entries.get(agentId)?.preview !== preview) return;
    this.entries.delete(agentId);
  }

  clear(): void {
    this.entries.clear();
  }
}
