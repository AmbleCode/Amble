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
  return async (context: TeamProofContext, proof: string, signal: AbortSignal, ownerId: string) => {
    const request = fetcher(`${config.projectUrl}/functions/v1/amble-team-access/consume`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      headers: {
        apikey: config.publishableKey,
        "x-amble-team-proof": proof,
        "x-amble-team-owner": ownerId,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(context),
    });
    let response: Response;
    let text: string;
    try {
      response = await request;
      text = await response.text();
    } catch (error) {
      throw new Error("TEAM_ACCESS_UNAVAILABLE", { cause: error });
    }
    if (response.status === 429 || response.status >= 500)
      throw new Error("TEAM_ACCESS_UNAVAILABLE");
    if (!response.ok || text.length > MAX_RESPONSE_CHARS) throw new Error("TEAM_ACCESS_DENIED");
    return JSON.parse(text) as unknown;
  };
}

/**
 * The one Team switch, held by the account service and off by default. A service that does not
 * have it, or says anything but yes, means off.
 */
export function createTeamSwitch(
  config: { projectUrl: string; publishableKey: string },
  fetcher: typeof fetch = fetch,
) {
  return async (): Promise<boolean> => {
    try {
      const response = await fetcher(`${config.projectUrl}/rest/v1/rpc/lyre_team_enabled`, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
        headers: { apikey: config.publishableKey, "Content-Type": "application/json" },
        body: "{}",
      });
      return response.ok && (await response.text()).trim() === "true";
    } catch {
      return false;
    }
  };
}
