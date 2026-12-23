/**
 * Writes the mode an agent reports back to it before anyone can prompt it.
 *
 * Amble skips a mode write when the agent already reports the wanted mode. An agent that reports one
 * mode and runs another then works without asking: kimi-code runs the `default_permission_mode` of
 * its own config.toml while session/new and session/load report "default".
 *
 * Portions of this behaviour, Apache-2.0, re-expressed here:
 * Copyright 2026 Supamaus Software Private Limited.
 */
import type { Logger } from "pino";

import type { AgentSession } from "../../../server/agent/agent-sdk-types.js";

/** The agent did not confirm its permission mode. */
export const ACP_MODE_UNCONFIRMED = "ACP_MODE_UNCONFIRMED";

/** JSON-RPC "method not found": this agent has no way to be told a mode. */
const METHOD_NOT_FOUND = -32601;

/**
 * Returns the session once its reported mode has been written to it. A refusal closes the session,
 * because it may be running with more access than the mode shown. An agent without the method keeps
 * its own mode, as before.
 */
export async function withConfirmedMode<S extends AgentSession>(
  session: S,
  logger: Logger,
): Promise<S> {
  try {
    const modeId = await session.getCurrentMode();
    // An agent that offers no modes has none to confirm.
    const offered = await session.getAvailableModes();
    if (offered.some((mode) => mode.id === modeId)) await session.setMode(modeId!);
  } catch (error) {
    if ((error as { code?: unknown }).code === METHOD_NOT_FOUND) {
      logger.warn(
        { diagnosticCode: ACP_MODE_UNCONFIRMED },
        "ACP agent cannot be told its permission mode; it keeps its own",
      );
      return session;
    }
    await session.close().catch((closeError: unknown) => {
      logger.warn(
        { err: closeError, diagnosticCode: ACP_MODE_UNCONFIRMED },
        "Failed to close an ACP session whose permission mode was refused",
      );
    });
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${ACP_MODE_UNCONFIRMED}: the agent refused its permission mode, so it was not started. ${reason}`,
      { cause: error },
    );
  }
  return session;
}
