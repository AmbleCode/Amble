import { getDesktopHost } from "@/desktop/host";
import {
  accountServiceConfiguration,
  getAccountAccessToken,
  getAccountBridge,
  isAccountSessionCurrent,
} from "@/features/account-billing/account";
import { createPeopleTransport } from "@/integrations/supabase";
import {
  PEOPLE_CODES,
  PeopleRequestSchema,
  PeopleResponseSchema,
  peopleFailure,
  type PeopleCommand,
} from "@getpaseo/protocol/account-teams";
import type { PeopleIdentity } from "./session";
import { peopleDeadline } from "./deadline";

/** The account owner supplies credentials; extension callers supply only a command. */
export async function exchangePeople(
  identity: PeopleIdentity,
  command: PeopleCommand,
  signal: AbortSignal,
) {
  return peopleDeadline(signal, (requestSignal) =>
    exchangeBounded(identity, command, requestSignal),
  );
}

async function exchangeBounded(
  identity: PeopleIdentity,
  command: PeopleCommand,
  signal: AbortSignal,
) {
  const current = () =>
    !signal.aborted && isAccountSessionCurrent(identity.userId, identity.generation);
  if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
  const input = PeopleRequestSchema.safeParse({ userId: identity.userId, command });
  if (!input.success) throw new Error("TEAMS_PEOPLE_INVALID");
  try {
    const bridge = getAccountBridge();
    let reply: unknown;
    if (getDesktopHost()) {
      // An older preload cannot fall through to a renderer-owned account token.
      if (!bridge?.teamsPeople) throw new Error("TEAMS_PEOPLE_UNAVAILABLE");
      try {
        reply = await bridge.teamsPeople(input.data);
      } catch (error) {
        // Electron wraps the exact Main diagnostic in its fixed IPC sentence.
        const message = error instanceof Error ? error.message : "";
        const match =
          /^Error invoking remote method 'lyre:account:teamsPeople': Error: ([A-Z_]+)$/.exec(
            message,
          );
        if (match && PEOPLE_CODES.some((code) => code === match[1])) {
          // eslint-disable-next-line preserve-caught-error -- Unwrap only an allowlisted IPC code; never expose the original Main error.
          throw new Error(match[1]);
        }
        throw peopleFailure(error);
      }
    } else {
      const config = accountServiceConfiguration();
      if (!config) throw new Error("TEAMS_PEOPLE_UNAVAILABLE");
      const token = await getAccountAccessToken();
      if (!token || !current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
      reply = await createPeopleTransport({ projectUrl: config.url, publishableKey: config.key })(
        input.data,
        { userId: identity.userId, accessToken: token, signal },
      );
    }
    if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const result = PeopleResponseSchema.safeParse(reply);
    if (!result.success) throw new Error("TEAMS_PEOPLE_UNAVAILABLE");
    if (result.data.userId !== identity.userId) throw new Error("ACCOUNT_AUTH_REQUIRED");
    return result.data;
  } catch (error) {
    if (!current()) {
      // eslint-disable-next-line preserve-caught-error -- A retired account cannot expose a late private transport cause.
      throw new Error("ACCOUNT_AUTH_REQUIRED");
    }
    throw peopleFailure(error);
  }
}
