import type {
  DangerousCommandPolicyGetRequest,
  DangerousCommandPolicySetRequest,
} from "@getpaseo/protocol/dangerous-commands";
import { DANGEROUS_COMMAND_POLICY_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import type { SessionOutboundMessage } from "../../../server/messages.js";
import {
  FLOOR_ENVIRONMENT_VARIABLE,
  FLOOR_POLICY_FILE,
  inspectFloorPolicy,
  saveFloorMode,
} from "./floor.js";

export type DangerousCommandPolicyRequest =
  | DangerousCommandPolicyGetRequest
  | DangerousCommandPolicySetRequest;

export interface DangerousCommandPolicySessionPorts {
  /** This computer's Amble home. The client never supplies or learns it. */
  home: string;
  /** Live owner authority, rechecked for every request. */
  canManage(): boolean;
  emit(message: SessionOutboundMessage): void;
}

/**
 * The `dangerous.commands.*` seam: reads or saves the same file the per-request floor reads. All
 * branching lives here so the core host settings session only dispatches.
 */
export async function handleDangerousCommandPolicyRequest(
  request: DangerousCommandPolicyRequest,
  ports: DangerousCommandPolicySessionPorts,
): Promise<void> {
  if (!ports.canManage()) {
    ports.emit({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        code: DANGEROUS_COMMAND_POLICY_DIAGNOSTIC_CODES.DENIED,
        error: "The dangerous-command check requires owner access to this computer.",
      },
    });
    return;
  }
  if (request.type === "dangerous.commands.get_policy.request") {
    ports.emit({
      type: "dangerous.commands.get_policy.response",
      payload: { requestId: request.requestId, policy: inspectFloorPolicy(ports.home) },
    });
    return;
  }
  const result = await saveFloorMode(ports.home, request.mode);
  if (result.ok) {
    ports.emit({
      type: "dangerous.commands.set_policy.response",
      payload: { requestId: request.requestId, policy: result.snapshot },
    });
    return;
  }
  let code: string = DANGEROUS_COMMAND_POLICY_DIAGNOSTIC_CODES.SAVE_FAILED;
  let error = "Amble could not save the dangerous-command setting. The previous file is unchanged.";
  if (result.reason === "environment") {
    code = DANGEROUS_COMMAND_POLICY_DIAGNOSTIC_CODES.ENVIRONMENT_OVERRIDE;
    error = `${FLOOR_ENVIRONMENT_VARIABLE} controls the dangerous-command check on this computer. Remove it there to use this setting.`;
  } else if (result.reason === "unreadable") {
    code = DANGEROUS_COMMAND_POLICY_DIAGNOSTIC_CODES.UNREADABLE;
    error = `Amble could not read ${FLOOR_POLICY_FILE} in this computer's Amble home. The check stays on and the file was not changed.`;
  }
  ports.emit({
    type: "rpc_error",
    payload: { requestId: request.requestId, requestType: request.type, code, error },
  });
}
