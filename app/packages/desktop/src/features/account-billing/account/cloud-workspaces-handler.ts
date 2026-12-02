import {
  CloudWorkspaceBridgeRequestSchema,
  type CloudWorkspaceBridgeRequest,
} from "@getpaseo/protocol/cloud-workspaces";
import { CloudWorkspaceTransportError } from "@getpaseo/client/cloud-workspaces";

interface Identity {
  userId: string;
  generation: number;
  accessToken: string;
  signal: AbortSignal;
}

export function createAccountCloudWorkspacesHandler(deps: {
  trusted(event: unknown): boolean;
  identity(): Promise<Identity | null>;
  current(identity: Identity): boolean;
  /** Read the current computer's host-owned permission over local IPC. */
  webAccessEnabled(): Promise<boolean>;
  exchange: ((request: CloudWorkspaceBridgeRequest, identity: Identity) => Promise<unknown>) | null;
}) {
  return async (event: unknown, input: unknown): Promise<unknown> => {
    if (!deps.trusted(event)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const identity = await deps.identity();
    if (!identity || identity.signal.aborted || !deps.current(identity))
      throw new Error("ACCOUNT_AUTH_REQUIRED");
    const request = CloudWorkspaceBridgeRequestSchema.safeParse(input);
    if (!request.success) throw new Error("CLOUD_CONTROL_REQUEST_INVALID");
    const requireWebAccess = async () => {
      const enabled = await deps.webAccessEnabled().catch(() => false);
      if (identity.signal.aborted || !deps.current(identity))
        throw new Error("ACCOUNT_AUTH_REQUIRED");
      if (!enabled) throw new Error("WEB_ACCESS_UNAVAILABLE");
    };
    await requireWebAccess();
    if (!deps.exchange) throw new Error("CLOUD_CONTROL_UNAVAILABLE");
    let result: unknown;
    try {
      result = await deps.exchange(request.data, identity);
    } catch (error) {
      // A disabled or unreachable owner gate also retires in-flight replies.
      await requireWebAccess();
      if (error instanceof CloudWorkspaceTransportError) {
        return {
          error: {
            code: error.code,
            message: "Cloud computer request could not be completed.",
            retryable: error.retryable,
            ...(error.operationId ? { operationId: error.operationId } : {}),
          },
        };
      }
      // eslint-disable-next-line preserve-caught-error -- IPC must not expose account credentials or private service causes.
      throw new Error("CLOUD_CONTROL_REQUEST_FAILED");
    }
    await requireWebAccess();
    return result;
  };
}
