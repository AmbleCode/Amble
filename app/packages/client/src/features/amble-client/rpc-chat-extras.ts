// Amble-owned chat RPCs: message reactions, chat artifacts and the desktop-control line with Stop.
// DaemonClient extends this class through AmbleClientRpc.
import type { AgentMemoryChange } from "@getpaseo/protocol/agent-memory";
import { AmbleClientSettingsBotRpc } from "./rpc-settings-bot-tools.js";

export abstract class AmbleClientChatExtrasRpc extends AmbleClientSettingsBotRpc {
  private requireMessageReactions(): void {
    if (this.hostFeatures()?.messageReactions !== true) {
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

  private requireAgentFormDrafts(): void {
    if (this.hostFeatures()?.agentFormDrafts !== true) {
      throw new Error("AGENT_FORM_DRAFT_UNAVAILABLE");
    }
  }

  /** What was typed into one of this chat's forms and not sent yet, from any device. */
  async getAgentFormDraft(agentId: string, key: string) {
    this.requireAgentFormDrafts();
    return this.sendNamespacedCorrelatedSessionRequest<"agent.form_draft.get.response">({
      message: { type: "agent.form_draft.get.request", agentId, key },
    });
  }

  /** Keeps unsent form input on the host for a day; null removes it. */
  async setAgentFormDraft(agentId: string, key: string, values: Record<string, string> | null) {
    this.requireAgentFormDrafts();
    return this.sendNamespacedCorrelatedSessionRequest<"agent.form_draft.set.response">({
      message: { type: "agent.form_draft.set.request", agentId, key, values },
    });
  }

  /** Runs `command` in the chat's folder on the host. Needs the host's terminal permission. */
  async runChatShellCommand(agentId: string, command: string) {
    if (this.hostFeatures()?.chatShell !== true) {
      throw new Error("CHAT_SHELL_UNAVAILABLE");
    }
    return this.sendNamespacedCorrelatedSessionRequest<"agent.shell.run.response">({
      message: { type: "agent.shell.run.request", agentId, command },
      // Above the host's own two-minute limit, so the host's answer arrives first.
      timeout: 150_000,
    });
  }

  private requireAgentMemory(): void {
    if (this.hostFeatures()?.agentMemory !== true) {
      throw new Error("AGENT_MEMORY_UNAVAILABLE");
    }
  }

  /** What this computer remembers, with the owner's memory settings. */
  async getAgentMemory() {
    this.requireAgentMemory();
    return this.sendNamespacedCorrelatedSessionRequest<"agent_memory.get_state.response">({
      message: { type: "agent_memory.get_state.request" },
    });
  }

  /** An owner edit, setting change or approval; returns the state after it. */
  async applyAgentMemoryChange(change: AgentMemoryChange) {
    this.requireAgentMemory();
    return this.sendNamespacedCorrelatedSessionRequest<"agent_memory.apply_change.response">({
      message: { type: "agent_memory.apply_change.request", change },
    });
  }

  private requireLibraryBackup(): void {
    if (this.hostFeatures()?.libraryBackup !== true) {
      throw new Error("LIBRARY_BACKUP_UNAVAILABLE");
    }
  }

  /** This computer's memory, presets and skills as one file's text. */
  async exportLibraryBackup() {
    this.requireLibraryBackup();
    return this.sendNamespacedCorrelatedSessionRequest<"library_backup.export.response">({
      message: { type: "library_backup.export.request" },
    });
  }

  /** Previews a backup file, or with `apply` adds those items. Nothing is replaced. */
  async restoreLibraryBackup(content: string, apply?: string[]) {
    this.requireLibraryBackup();
    return this.sendNamespacedCorrelatedSessionRequest<"library_backup.restore.response">({
      message: { type: "library_backup.restore.request", content, ...(apply ? { apply } : {}) },
    });
  }

  private requireChatArtifacts(): void {
    if (this.hostFeatures()?.chatArtifacts !== true) {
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
    if (this.hostFeatures()?.computerControlStop !== true) {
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
    if (this.hostFeatures()?.computerDesktopPreview !== true) {
      throw new Error("COMPUTER_CONTROL_UNAVAILABLE");
    }
    return this.sendNamespacedCorrelatedSessionRequest<"computer.control.preview.response">({
      message: { type: "computer.control.preview.request", agentId },
    });
  }

  /** The app or web preview this agent is driving, or a null preview. */
  async getAgentPreviewActivity(agentId: string, seenFrameId: string | null) {
    if (this.lastServerInfoMessage?.features?.agentPreviewActivity !== true) {
      throw new Error("AGENT_PREVIEW_ACTIVITY_UNAVAILABLE");
    }
    return this.sendNamespacedCorrelatedSessionRequest<"agent.preview_activity.response">({
      message: { type: "agent.preview_activity.request", agentId, seenFrameId },
    });
  }

  async stopComputerControl(agentId: string) {
    this.requireComputerControl();
    return this.sendNamespacedCorrelatedSessionRequest<"computer.control.stop.response">({
      message: { type: "computer.control.stop.request", agentId },
    });
  }
}
