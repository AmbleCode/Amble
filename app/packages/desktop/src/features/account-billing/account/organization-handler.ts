import {
  OrganizationRequestSchema,
  OrganizationResponseSchema,
  organizationFailure,
  type OrganizationRequest,
  type OrganizationResponse,
} from "@getpaseo/protocol/account-organizations";
import type { OrganizationAuthorization } from "../../../integrations/supabase/index.js";

interface BoundIdentity extends OrganizationAuthorization {
  readonly generation: number;
}

/** Existing trusted frame and account authority precede input parsing and dispatch. */
export function createOrganizationHandler(deps: {
  trusted(event: unknown): boolean;
  identity(): BoundIdentity | null;
  current(identity: BoundIdentity): boolean;
  exchange:
    | ((request: OrganizationRequest, identity: BoundIdentity) => Promise<OrganizationResponse>)
    | null;
}) {
  return async (event: unknown, input: unknown): Promise<OrganizationResponse> => {
    if (!deps.trusted(event)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const identity = deps.identity();
    if (!identity || identity.signal.aborted || !deps.current(identity))
      throw new Error("ACCOUNT_AUTH_REQUIRED");
    const parsed = OrganizationRequestSchema.safeParse(input);
    if (!parsed.success) throw new Error("ORG_INVALID");
    if (parsed.data.userId !== identity.userId) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (!deps.exchange) throw new Error("ORG_UNAVAILABLE");
    const stillAuthorized = () => {
      const now = deps.identity();
      return (
        now?.userId === identity.userId &&
        now.generation === identity.generation &&
        !now.signal.aborted &&
        !identity.signal.aborted &&
        deps.current(identity)
      );
    };
    try {
      const response = await deps.exchange(parsed.data, identity);
      if (!stillAuthorized()) throw new Error("ACCOUNT_AUTH_REQUIRED");
      const result = OrganizationResponseSchema.safeParse(response);
      if (!result.success) throw new Error("ORG_UNAVAILABLE");
      if (result.data.userId !== identity.userId) throw new Error("ACCOUNT_AUTH_REQUIRED");
      return result.data;
    } catch (error) {
      // A late refusal belongs to the retired account just as a late success does.
      if (!stillAuthorized()) {
        // eslint-disable-next-line preserve-caught-error -- IPC exposes only the safe code, never private account/provider causes.
        throw new Error("ACCOUNT_AUTH_REQUIRED");
      }
      throw organizationFailure(error);
    }
  };
}
