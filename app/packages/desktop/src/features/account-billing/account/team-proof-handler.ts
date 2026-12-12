import { TeamProofContextSchema, type TeamProofContext } from "@getpaseo/protocol/team-member";
import { z } from "zod";
import type { OrganizationAuthorization } from "../../../integrations/supabase/index.js";

const Request = z.strictObject({
  userId: z.string().uuid(),
  context: TeamProofContextSchema,
  receipt: z.string().regex(/^[a-f0-9]{64}$/),
});

interface BoundIdentity extends OrganizationAuthorization {
  readonly generation: number;
}

/** Existing trusted frame and account authority precede input parsing and dispatch. */
export function createTeamProofHandler(deps: {
  trusted(event: unknown): boolean;
  identity(): BoundIdentity | null;
  current(identity: BoundIdentity): boolean;
  issue:
    | ((input: { context: TeamProofContext; receipt: string }, token: string) => Promise<void>)
    | null;
}) {
  return async (event: unknown, input: unknown): Promise<void> => {
    if (!deps.trusted(event)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const identity = deps.identity();
    if (!identity || identity.signal.aborted || !deps.current(identity))
      throw new Error("ACCOUNT_AUTH_REQUIRED");
    const parsed = Request.safeParse(input);
    if (!parsed.success || parsed.data.userId !== identity.userId || !deps.issue)
      throw new Error("TEAM_ACCESS_DENIED");
    try {
      await deps.issue(
        { context: parsed.data.context, receipt: parsed.data.receipt },
        identity.accessToken,
      );
    } catch (error) {
      const refused = error instanceof Error && error.message === "TEAM_ACCESS_DENIED";
      // eslint-disable-next-line preserve-caught-error -- IPC exposes only the safe code.
      throw new Error(refused ? "TEAM_ACCESS_DENIED" : "TEAM_ACCESS_UNAVAILABLE");
    }
  };
}
