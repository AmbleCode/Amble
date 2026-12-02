import type {
  WorkspaceBoardRequest,
  WorkspaceBoardResponse,
} from "@getpaseo/protocol/workspace-board";
import type { WorkspaceBoardAuthority, WorkspaceBoardService } from "./service.js";

const REQUEST_ID = /^[A-Za-z0-9_:@.-]{1,200}$/;

/**
 * Compose once per connection from the host-shared service and a CURRENT
 * authority factory. Never capture a grant snapshot here.
 */
export function createWorkspaceBoardSession(
  service: WorkspaceBoardService,
  authority: () => WorkspaceBoardAuthority,
): (input: unknown) => Promise<WorkspaceBoardResponse> {
  return async (input: unknown): Promise<WorkspaceBoardResponse> => {
    const requestId =
      input &&
      typeof input === "object" &&
      "requestId" in input &&
      typeof input.requestId === "string"
        ? input.requestId.slice(0, 200)
        : "invalid";
    const result = await service.handle(input, authority());
    return {
      type: "workspace_board_response",
      payload: { requestId: REQUEST_ID.test(requestId) ? requestId : "invalid", result },
    };
  };
}

/** Type-only helper for the integration owner's request route. */
export type WorkspaceBoardSessionRequest = WorkspaceBoardRequest;
