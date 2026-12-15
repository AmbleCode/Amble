// Amble-owned chat RPCs: message reactions, chat artifacts and the desktop-control line with Stop.
// DaemonClient extends this class through AmbleClientRpc.
import { AmbleClientSettingsBotRpc } from "./rpc-settings-bot-tools.js";

export abstract class AmbleClientChatExtrasRpc extends AmbleClientSettingsBotRpc {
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

  private requireChatArtifacts(): void {
    if (this.lastServerInfoMessage?.features?.chatArtifacts !== true) {
      throw new Error("CHAT_ARTIFACTS_UNAVAILABLE");
    }
  }

  /** The host's saved list of what this chat made or was given. */
  async listChatArtifacts(agentId: string) {
    this.requireChatArtifacts();
    return this.sendNamespacedCorrelatedSessionRequest<"agent.artifacts.list.response">({
      message: { type: "agent.artifacts.list.request", agentId },
    });
  }

  /** Deletes one entry and the host's copy of it, or all of them. Project files stay. */
  async deleteChatArtifacts(agentId: string, artifactId?: string) {
    this.requireChatArtifacts();
    return this.sendNamespacedCorrelatedSessionRequest<"agent.artifacts.delete.response">({
      message: {
        type: "agent.artifacts.delete.request",
        agentId,
        ...(artifactId ? { artifactId } : {}),
      },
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

  async getComputerDesktopPreview(agentId: string) {
    if (this.lastServerInfoMessage?.features?.computerDesktopPreview !== true) {
      throw new Error("COMPUTER_CONTROL_UNAVAILABLE");
    }
    return this.sendNamespacedCorrelatedSessionRequest<"computer.control.preview.response">({
      message: { type: "computer.control.preview.request", agentId },
    });
  }

  async stopComputerControl(agentId: string) {
    this.requireComputerControl();
    return this.sendNamespacedCorrelatedSessionRequest<"computer.control.stop.response">({
      message: { type: "computer.control.stop.request", agentId },
    });
  }
}
