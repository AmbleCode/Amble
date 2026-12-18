// Behaviour adapted from the agent-importers plugin in
// NousResearch/hermes-official-plugins (MIT). See legal/licenses/hermes-official-plugins-2fadff8-MIT.txt.
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { AgentSetupScanResult } from "@getpaseo/protocol/agent-setup-import";
import { scanAgentSetups } from "./scan.js";

type ScanMessage = Extract<SessionInboundMessage, { type: "agent.setup.scan.request" }>;

interface Dependencies {
  allowed(): boolean;
  emit(message: SessionOutboundMessage): void;
  /** Test seam only; the production composition reads the account home. */
  scan?: (sources: ScanMessage["sources"]) => Promise<AgentSetupScanResult>;
  signal?: AbortSignal;
}

/** The scan is read-only and owner-only; no project or path is accepted from the wire. */
export async function handleAgentSetupScan(
  message: ScanMessage,
  deps: Dependencies,
): Promise<void> {
  if (!deps.allowed()) {
    deps.emit({
      type: "rpc_error",
      payload: {
        requestId: message.requestId,
        requestType: message.type,
        code: "AGENT_SETUP_DENIED",
        error: "Importing from another agent is unavailable for this connection.",
      },
    });
    return;
  }
  try {
    const result = await (deps.scan ?? ((sources) => scanAgentSetups({ sources })))(
      message.sources,
    );
    if (!deps.allowed()) {
      deps.emit({
        type: "rpc_error",
        payload: {
          requestId: message.requestId,
          requestType: message.type,
          code: "AGENT_SETUP_DENIED",
          error: "Importing from another agent is unavailable for this connection.",
        },
      });
      return;
    }
    deps.emit({
      type: "agent.setup.scan.response",
      payload: { requestId: message.requestId, ...result },
    });
  } catch (error) {
    const code =
      error instanceof Error && error.message === "AGENT_SETUP_CANCELED"
        ? "AGENT_SETUP_CANCELED"
        : "AGENT_SETUP_FAILED";
    deps.emit({
      type: "rpc_error",
      payload: {
        requestId: message.requestId,
        requestType: message.type,
        code,
        error: code === "AGENT_SETUP_CANCELED" ? "The scan was canceled." : "The scan failed.",
      },
    });
  }
}
