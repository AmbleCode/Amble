import type { TeamProofContext } from "@getpaseo/protocol/team-member";
import { getDesktopHost } from "@/desktop/host";
import {
  accountServiceConfiguration,
  getAccountAccessToken,
  getAccountBridge,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
} from "@/features/account-billing/account";
import { createTeamProofIssuer } from "@/integrations/supabase";
import { organizationFetch } from "./network";

function randomReceipt(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Asks the account service to vouch for this account to one computer, once. */
export async function issueTeamProof(userId: string, context: TeamProofContext): Promise<string> {
  const generation = getAccountSessionGeneration();
  const current = () => isAccountSessionCurrent(userId, generation);
  if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
  const receipt = randomReceipt();
  if (getDesktopHost()) {
    // An older desktop shell must never fall back to a renderer-held account token.
    const bridge = getAccountBridge();
    if (!bridge?.teamProof) throw new Error("TEAM_ACCESS_UNAVAILABLE");
    await bridge.teamProof({ userId, context, receipt });
  } else {
    const config = accountServiceConfiguration();
    const accessToken = await getAccountAccessToken();
    if (!config || !accessToken || !current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    await createTeamProofIssuer(
      { projectUrl: config.url, publishableKey: config.key },
      organizationFetch,
    )({ context, receipt }, accessToken);
  }
  if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
  return receipt;
}
