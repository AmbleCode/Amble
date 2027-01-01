import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { HostMemoryError, type HostMemory } from "./store.js";

type MemoryMessage = Extract<
  SessionInboundMessage,
  { type: "agent_memory.get_state.request" | "agent_memory.apply_change.request" }
>;

export interface HostMemorySessionOptions {
  /** Absent on a host composed without memory. */
  memory: HostMemory | undefined;
  /** Memory is the owner's own: reading and changing both need daemon management. */
  allowed(): boolean;
  emit(message: SessionOutboundMessage, source?: object): void;
}

export class HostMemorySession {
  constructor(private readonly options: HostMemorySessionOptions) {}

  dispatch(msg: SessionInboundMessage, source?: object): Promise<void> | undefined {
    if (
      msg.type !== "agent_memory.get_state.request" &&
      msg.type !== "agent_memory.apply_change.request"
    )
      return undefined;
    return this.run(msg, source);
  }

  private async run(msg: MemoryMessage, source?: object): Promise<void> {
    const { memory } = this.options;
    let state = null;
    let error: string | null = null;
    try {
      if (!this.options.allowed()) throw new HostMemoryError("Only the owner can use memory.");
      if (!memory) throw new HostMemoryError("Memory is unavailable on this computer.");
      if (msg.type === "agent_memory.apply_change.request") {
        const { change } = msg;
        if (change.kind === "settings") await memory.updateSettings(change.settings);
        else if (change.kind === "bot_settings")
          await memory.forBot(change.botId).updateSwitches(change);
        else if (change.kind === "undo") await memory.forBot(change.botId).undo(change.historyId);
        else {
          const store = change.botId ? memory.forBot(change.botId) : memory;
          if (change.kind === "write") await store.ownerWrite(change.target, change.operation);
          else await store.decide(change.pendingId, change.approve);
        }
      }
      state = await memory.state();
    } catch (caught) {
      error = caught instanceof HostMemoryError ? caught.message : "Memory is unavailable.";
    }
    this.options.emit(
      {
        type:
          msg.type === "agent_memory.get_state.request"
            ? "agent_memory.get_state.response"
            : "agent_memory.apply_change.response",
        payload: { requestId: msg.requestId, state, error },
      },
      source,
    );
  }
}
