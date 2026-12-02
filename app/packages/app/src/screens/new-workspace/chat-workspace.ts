import type { CreateWorkspaceRequestOptions } from "@getpaseo/client/internal/daemon-client";
import type { WorkspaceCreateResponse } from "@getpaseo/protocol/messages";
import { WORKSPACE_REQUEST_KEY_CONFLICT, WorkspaceRequestKeyConflictError } from "@/composer/draft";

type CreateChatWorkspaceRequest = Pick<
  CreateWorkspaceRequestOptions,
  "agent" | "firstAgentContext" | "idempotencyKey" | "onEvent"
>;

type CreateWorkspace = (
  input: CreateWorkspaceRequestOptions,
) => Promise<WorkspaceCreateResponse["payload"]>;

async function createWorkspaceOnce(
  createWorkspace: CreateWorkspace,
  request: CreateChatWorkspaceRequest,
) {
  let result: WorkspaceCreateResponse["payload"];
  try {
    result = await createWorkspace({
      source: { kind: "chat" },
      ...request,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes(WORKSPACE_REQUEST_KEY_CONFLICT)) {
      throw new WorkspaceRequestKeyConflictError(error);
    }
    throw new Error("CHAT_WORKSPACE_CREATE_FAILED: Couldn't prepare this chat. Try again.", {
      cause: error,
    });
  }
  if (result.error === WORKSPACE_REQUEST_KEY_CONFLICT) {
    throw new WorkspaceRequestKeyConflictError();
  }
  if (result.error || !result.workspace) {
    throw new Error("CHAT_WORKSPACE_CREATE_FAILED: Couldn't prepare this chat. Try again.");
  }
  return { workspace: result.workspace, agent: result.agent };
}

export async function createChatWorkspace(input: {
  supported: boolean;
  createWorkspace: CreateWorkspace;
  request: CreateChatWorkspaceRequest;
  onRequestKeyConflict?: () => string;
}) {
  if (!input.supported) {
    throw new Error(
      "CHAT_WORKSPACE_UNAVAILABLE: Select a workspace or connect to an updated owner host to start a chat.",
    );
  }
  try {
    return await createWorkspaceOnce(input.createWorkspace, input.request);
  } catch (error) {
    if (!(error instanceof WorkspaceRequestKeyConflictError) || !input.onRequestKeyConflict) {
      throw error;
    }
    const idempotencyKey = input.onRequestKeyConflict();
    try {
      return await createWorkspaceOnce(input.createWorkspace, {
        ...input.request,
        idempotencyKey,
      });
    } catch (retryError) {
      if (retryError instanceof WorkspaceRequestKeyConflictError) {
        throw new WorkspaceRequestKeyConflictError(retryError);
      }
      throw retryError;
    }
  }
}
