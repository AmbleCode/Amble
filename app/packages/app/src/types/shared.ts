// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentPermissionRequest } from "@amble/protocol/agent-types";

/**
 * Pending permission structure
 * Uses actual ACP types instead of any
 */
export interface PendingPermission {
  key: string;
  agentId: string;
  request: AgentPermissionRequest;
}

// Agent info interface is provided by SessionContext's Agent type
