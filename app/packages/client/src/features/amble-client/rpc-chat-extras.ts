// Amble-owned chat RPCs: message reactions and the desktop-control line with Stop.
// DaemonClient extends this class through AmbleClientRpc.
import { AmbleClientSettingsSongRpc } from "./rpc-settings-song-tools.js";

export abstract class AmbleClientChatExtrasRpc extends AmbleClientSettingsSongRpc {
  private requireMessageReactions(): void {
    if (this.lastServerInfoMessage?.features?.messageReactions !== true) {
      throw new Error("MESSAGE_REACTION_UNAVAILABLE");
    }
  }

  /** The agent's reactions, and `agent.reactions.changed` for it from then on. */
  async getMessageReactions(agentId: string) {
    this.requireMessageReactions();
    return this.sendNamespacedCorrelatedSessionRequest<"agent.reactions.get.response">({
      message: { type: "agent.reactions.get.request", agentId },
    });
  }

  /** Sets the person's reaction on one reply; null takes it back. */
  async setMessageReaction(agentId: string, messageId: string, emoji: string | null) {
    this.requireMessageReactions();
    return this.sendNamespacedCorrelatedSessionRequest<"agent.reactions.set.response">({
      message: { type: "agent.reactions.set.request", agentId, messageId, emoji },
    });
  }

  private requireComputerControl(): void {
    if (this.lastServerInfoMessage?.features?.computerControlStop !== true) {
      throw new Error("COMPUTER_CONTROL_UNAVAILABLE");
    }
  }

  async getComputerControl(agentId: string) {
    this.requireComputerControl();
    return this.sendNamespacedCorrelatedSessionRequest<"computer.control.get.response">({
      message: { type: "computer.control.get.request", agentId },
    });
  }

  async stopComputerControl(agentId: string) {
    this.requireComputerControl();
    return this.sendNamespacedCorrelatedSessionRequest<"computer.control.stop.response">({
      message: { type: "computer.control.stop.request", agentId },
    });
  }
}
