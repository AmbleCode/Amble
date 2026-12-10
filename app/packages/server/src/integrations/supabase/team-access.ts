/**
 * Redeems a teammate's one-use proof at the fixed account service. This computer sends no account
 * credential, only the public project key and the proof.
 */
import type { TeamProofContext } from "@getpaseo/protocol/team-member";

const MAX_RESPONSE_CHARS = 8192;

export function createTeamProofVerifier(
  config: { projectUrl: string; publishableKey: string },
  fetcher: typeof fetch = fetch,
) {
  return async (context: TeamProofContext, proof: string, signal: AbortSignal) => {
    const response = await fetcher(`${config.projectUrl}/functions/v1/amble-team-access/consume`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      headers: {
        apikey: config.publishableKey,
        "x-amble-team-proof": proof,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(context),
    });
    const text = await response.text();
    if (!response.ok || text.length > MAX_RESPONSE_CHARS) throw new Error("TEAM_ACCESS_DENIED");
    return JSON.parse(text) as unknown;
  };
}
