import { getDesktopHost } from "@/desktop/host";
import {
  accountServiceConfiguration,
  getAccountAccessToken,
  getAccountBridge,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
} from "@/features/account-billing/account";
import { createOrganizationTransport } from "@/integrations/supabase";
import {
  ORGANIZATION_CODES,
  OrganizationResponseSchema,
  organizationFailure,
  type OrganizationCommand,
  type OrganizationResponse,
} from "@getpaseo/protocol/account-organizations";
import { organizationFetch } from "./network";

/** The account owner supplies the credential; callers supply only a command. */
export async function exchangeOrganization(
  userId: string,
  command: OrganizationCommand,
  signal: AbortSignal = new AbortController().signal,
): Promise<OrganizationResponse> {
  const generation = getAccountSessionGeneration();
  const current = () => !signal.aborted && isAccountSessionCurrent(userId, generation);
  if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
  try {
    const reply = getDesktopHost()
      ? await throughDesktop(userId, command)
      : await direct(userId, command, signal, current);
    if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const result = OrganizationResponseSchema.safeParse(reply);
    if (!result.success) throw new Error("ORG_UNAVAILABLE");
    if (result.data.userId !== userId) throw new Error("ACCOUNT_AUTH_REQUIRED");
    return result.data;
  } catch (error) {
    if (!current()) {
      // eslint-disable-next-line preserve-caught-error -- A retired account's failure must not retain private causes.
      throw new Error("ACCOUNT_AUTH_REQUIRED");
    }
    throw organizationFailure(error);
  }
}

async function throughDesktop(userId: string, command: OrganizationCommand): Promise<unknown> {
  // An older desktop shell must never fall back to a renderer-held account token.
  const bridge = getAccountBridge();
  if (!bridge?.organizations) throw new Error("ORG_UNAVAILABLE");
  try {
    return await bridge.organizations({ userId, command });
  } catch (error) {
    // Electron wraps the main process's code in a fixed sentence.
    const message = error instanceof Error ? error.message : "";
    const code = /^Error invoking remote method 'lyre:account:organizations': Error: ([A-Z_]+)$/
      .exec(message)
      ?.at(1);
    // eslint-disable-next-line preserve-caught-error -- Unwrap only an allowlisted code; never expose the original main-process error.
    throw new Error(ORGANIZATION_CODES.find((known) => known === code) ?? "ORG_UNAVAILABLE");
  }
}

async function direct(
  userId: string,
  command: OrganizationCommand,
  signal: AbortSignal,
  current: () => boolean,
): Promise<unknown> {
  const config = accountServiceConfiguration();
  const accessToken = await getAccountAccessToken();
  if (!config) throw new Error("ORG_UNAVAILABLE");
  if (!accessToken || !current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
  return createOrganizationTransport(
    { projectUrl: config.url, publishableKey: config.key },
    organizationFetch,
  )({ userId, command }, { userId, accessToken, signal });
}
