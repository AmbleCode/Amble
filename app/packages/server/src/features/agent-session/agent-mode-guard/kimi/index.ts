import { KimiACPAgentClient as UpstreamKimiACPAgentClient } from "../../../../server/agent/providers/kimi-acp-agent.js";
import type { AgentSession } from "../../../../server/agent/agent-sdk-types.js";
import { withConfirmedMode } from "../confirm-reported-mode.js";

/** Kimi runs its own config.toml mode while reporting "default", so the shown mode is written. */
export class KimiACPAgentClient extends UpstreamKimiACPAgentClient {
  private readonly modeLogger: ConstructorParameters<
    typeof UpstreamKimiACPAgentClient
  >[0]["logger"];

  constructor(...args: ConstructorParameters<typeof UpstreamKimiACPAgentClient>) {
    super(...args);
    this.modeLogger = args[0].logger;
  }

  override async createSession(
    ...args: Parameters<UpstreamKimiACPAgentClient["createSession"]>
  ): Promise<AgentSession> {
    return withConfirmedMode(await super.createSession(...args), this.modeLogger);
  }

  override async resumeSession(
    ...args: Parameters<UpstreamKimiACPAgentClient["resumeSession"]>
  ): ReturnType<UpstreamKimiACPAgentClient["resumeSession"]> {
    return withConfirmedMode(await super.resumeSession(...args), this.modeLogger);
  }
}
