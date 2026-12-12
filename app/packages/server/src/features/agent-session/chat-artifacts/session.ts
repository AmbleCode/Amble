import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type { ChatArtifactList, ChatArtifactsService } from "./service.js";

type ArtifactsMessage = Extract<
  SessionInboundMessage,
  { type: "agent.artifacts.list.request" | "agent.artifacts.delete.request" }
>;

export interface ChatArtifactsSessionOptions {
  /** Absent on a host composed without the artifact record. */
  service: ChatArtifactsService | undefined;
  canRead(): boolean;
  canWrite(): boolean;
  emitForSource(message: SessionOutboundMessage, source?: object): void;
}

/** `agent.artifacts.*`: reading needs workspace read, deleting needs workspace write. */
export class ChatArtifactsSession {
  constructor(private readonly options: ChatArtifactsSessionOptions) {}

  dispatch(msg: SessionInboundMessage, source?: object): Promise<void> | undefined {
    if (
      msg.type !== "agent.artifacts.list.request" &&
      msg.type !== "agent.artifacts.delete.request"
    )
      return undefined;
    return this.run(msg, source);
  }

  private async run(msg: ArtifactsMessage, source?: object): Promise<void> {
    const { service } = this.options;
    const reading = msg.type === "agent.artifacts.list.request";
    const allowed = () => (reading ? this.options.canRead() : this.options.canWrite());
    let list: ChatArtifactList = { artifacts: [], cwd: null };
    let error: string | null = null;
    try {
      if (!allowed()) error = "CHAT_ARTIFACTS_DENIED";
      else if (!service) error = "CHAT_ARTIFACTS_UNAVAILABLE";
      else if (reading) list = await service.list(msg.agentId);
      else list = await service.remove(msg.agentId, msg.artifactId);
      // Access can be withdrawn while the host was reading.
      if (!error && !allowed()) {
        list = { artifacts: [], cwd: null };
        error = "CHAT_ARTIFACTS_DENIED";
      }
    } catch {
      error = "CHAT_ARTIFACTS_UNAVAILABLE";
    }
    this.options.emitForSource(
      {
        type: reading ? "agent.artifacts.list.response" : "agent.artifacts.delete.response",
        payload: { requestId: msg.requestId, agentId: msg.agentId, ...list, error },
      },
      source,
    );
  }
}
