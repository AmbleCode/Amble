import {
  PeopleRequestSchema,
  PeopleResponseSchema,
  peopleFailure,
  type PeopleRequest,
  type PeopleResponse,
} from "@getpaseo/protocol/account-teams";
import type { PeopleAuthorization } from "../../../integrations/supabase/index.js";

interface BoundIdentity extends PeopleAuthorization {
  readonly generation: number;
}

/** Existing trusted frame and account authority precede input parsing and dispatch. */
export function createPeopleHandler(deps: {
  trusted(event: unknown): boolean;
  identity(): BoundIdentity | null;
  current(identity: BoundIdentity): boolean;
  exchange: ((request: PeopleRequest, identity: BoundIdentity) => Promise<PeopleResponse>) | null;
}) {
  return async (event: unknown, input: unknown): Promise<PeopleResponse> => {
    if (!deps.trusted(event)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const identity = deps.identity();
    if (!identity || identity.signal.aborted || !deps.current(identity))
      throw new Error("ACCOUNT_AUTH_REQUIRED");
    const parsed = PeopleRequestSchema.safeParse(input);
    if (!parsed.success) throw new Error("TEAMS_PEOPLE_INVALID");
    if (parsed.data.userId !== identity.userId) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (!deps.exchange) throw new Error("TEAMS_PEOPLE_UNAVAILABLE");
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
      const result = PeopleResponseSchema.safeParse(response);
      if (!result.success) throw new Error("TEAMS_PEOPLE_UNAVAILABLE");
      if (result.data.userId !== identity.userId) throw new Error("ACCOUNT_AUTH_REQUIRED");
      return result.data;
    } catch (error) {
      // A late refusal belongs to the retired account just as a late success does.
      if (!stillAuthorized()) {
        // eslint-disable-next-line preserve-caught-error -- IPC exposes only the safe code, never private account/provider causes.
        throw new Error("ACCOUNT_AUTH_REQUIRED");
      }
      throw peopleFailure(error);
    }
  };
}
