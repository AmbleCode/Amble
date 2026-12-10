import type { TeamProofContext } from "@getpaseo/protocol/team-member";

const DEADLINE_MS = 15_000;

/**
 * Registers a one-use receipt that this signed-in account is a member of the team named in
 * `context`, for that computer and challenge only. The account token goes to the fixed account
 * service and nowhere else.
 */
export function createTeamProofIssuer(
  config: { projectUrl: string; publishableKey: string },
  fetcher: (url: string, init: RequestInit) => Promise<Response> = fetch,
) {
  return async (
    input: { context: TeamProofContext; receipt: string },
    accessToken: string,
  ): Promise<void> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEADLINE_MS);
    try {
      const response = await fetcher(`${config.projectUrl}/rest/v1/rpc/lyre_team_access_issue`, {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        signal: controller.signal,
        headers: {
          apikey: config.publishableKey,
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_context: input.context, p_proof: input.receipt }),
      });
      const text = await response.text();
      // Busy or broken is not a refusal: the connection keeps its lease and asks again.
      if (response.status === 429 || response.status >= 500)
        throw new Error("TEAM_ACCESS_UNAVAILABLE");
      const reply = response.ok && text.length <= 4096 ? (JSON.parse(text) as unknown) : null;
      if (!reply || typeof reply !== "object" || !("expiresAt" in reply)) {
        const rate = !!reply && (reply as { denied?: unknown }).denied === "rate";
        throw new Error(rate ? "TEAM_ACCESS_UNAVAILABLE" : "TEAM_ACCESS_DENIED");
      }
    } finally {
      clearTimeout(timer);
    }
  };
}
