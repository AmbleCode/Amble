import {
  PreviewAccountAssociatedSchema,
  PreviewAccountRestoredSchema,
  type PreviewOffer,
} from "@amble/protocol/client-preview";
import { identityRequest } from "@/features/pairing/client-identity";
import { boundedRestoreFailureCode } from "./restore";

/**
 * App-user restoration over the preview channel. An app user who is already
 * paired to one app associates that original grant with the signed-in account,
 * then restores host-issued app-only credentials for exactly the apps its live
 * account decision allows. Nothing here selects an account, app or role: the
 * host resolves all three, and every returned credential is revalidated live by
 * the host on use.
 *
 * The two envelopes use a raw identity-challenge exchange. Association rides the
 * `preview.link` operation but its result is `{ type, appId }`, not the
 * `{ linked: true }` an ordinary link returns, so it passes `expectLinked:false`
 * to the shared identity runner.
 */

export interface AccountPreviewHostConnection {
  connectionId: string;
  credential: string;
  offer: PreviewOffer;
}

/** Host-issued app credential as the transport returns it; the runner adds the host. */
export interface AccountPreviewTransportGrant {
  appId: string;
  target: { workspaceId: string; scriptName: string };
  credential: string;
}

export interface AccountPreviewGrant extends AccountPreviewTransportGrant {
  /** Host that issued the credential; the client stores it with that host's offer. */
  serverId: string;
}

export interface AccountPreviewTransport {
  associate(input: {
    offer: PreviewOffer;
    credential: string;
    accessToken: string;
  }): Promise<{ appId: string }>;
  restore(input: {
    offer: PreviewOffer;
    accessToken: string;
  }): Promise<readonly AccountPreviewTransportGrant[]>;
}

export interface AccountPreviewChannelPort<C> {
  open(offer: PreviewOffer): Promise<C>;
  exchange(channel: C, value: unknown): Promise<unknown>;
}

type ProvenRequest<C> = (
  host: string,
  operation: string,
  authority: string,
  input: Record<string, unknown>,
  open: () => Promise<C>,
  exchange: (channel: C, value: unknown) => Promise<unknown>,
  options?: { expectLinked?: boolean },
) => Promise<unknown>;

const defaultProven: ProvenRequest<{ close(): unknown }> = (
  host,
  operation,
  authority,
  input,
  open,
  exchange,
  options,
) => identityRequest(host, operation, authority, input, open, exchange, options);

/**
 * The concrete transport used by a client. It issues `amble.preview.associate`
 * (authority is the original preview credential, operation `preview.link`) and
 * `amble.preview.restore` (authority is the account bearer, operation
 * `preview.enroll`) over the supplied encrypted channel.
 */
export function createChannelAccountPreviewTransport<C extends { close(): unknown }>(
  port: AccountPreviewChannelPort<C>,
  proven: ProvenRequest<C> = defaultProven as unknown as ProvenRequest<C>,
): AccountPreviewTransport {
  return {
    async associate(input) {
      const result = await proven(
        input.offer.serverId,
        "preview.link",
        input.credential,
        {
          type: "amble.preview.associate",
          credential: input.credential,
          accessToken: input.accessToken,
        },
        () => port.open(input.offer),
        (channel, value) => port.exchange(channel, value),
        { expectLinked: false },
      );
      return { appId: PreviewAccountAssociatedSchema.parse(result).appId };
    },
    async restore(input) {
      const result = await proven(
        input.offer.serverId,
        "preview.enroll",
        input.accessToken,
        { type: "amble.preview.restore", accessToken: input.accessToken },
        () => port.open(input.offer),
        (channel, value) => port.exchange(channel, value),
      );
      return PreviewAccountRestoredSchema.parse(result).grants.map((grant) => ({
        appId: grant.appId,
        target: { workspaceId: grant.target.workspaceId, scriptName: grant.target.scriptName },
        credential: grant.credential,
      }));
    },
  };
}

export interface AccountPreviewRestoreFailure {
  serverId: string;
  /** Bounded diagnostic code; raw transport or provider text is never surfaced. */
  code: string;
}

export interface AccountPreviewRestoreRun {
  /** Connection ids whose original grant was associated with the account. */
  associated: string[];
  grants: AccountPreviewGrant[];
  /** Hosts that answered restore successfully, including an empty grant list. */
  restoredHosts: string[];
  failures: AccountPreviewRestoreFailure[];
  /** Bounded reason the run could not attempt restoration, else null. */
  code: string | null;
}

export interface AccountPreviewRestoreDependencies {
  /** The preview connections already saved on this device. */
  savedConnections(): Promise<readonly AccountPreviewHostConnection[]>;
  /** The live account bearer, or null when this device is signed out. */
  getAccessToken(): Promise<string | null>;
  transport: AccountPreviewTransport;
  /** Persist the host-issued app-only credentials; the owning store decides where. */
  storeGrants(
    grants: readonly AccountPreviewGrant[],
    restoredHosts: readonly string[],
  ): Promise<void>;
}

/**
 * Associate every saved preview grant with the account, then restore the
 * host-issued app-only credentials for each host. Grouping is by host because
 * one `restore` covers every app the account may use on that host. A failure on
 * one host never clears another, and nothing is persisted without credentials.
 */
export async function runAccountPreviewRestore(
  deps: AccountPreviewRestoreDependencies,
  targetServerId?: string,
): Promise<AccountPreviewRestoreRun> {
  const base = {
    associated: [],
    grants: [],
    restoredHosts: [],
    failures: [] as AccountPreviewRestoreFailure[],
  };
  const connections = await deps.savedConnections();
  if (connections.length === 0) return { ...base, code: null };
  let accessToken: string | null = null;
  try {
    accessToken = await deps.getAccessToken();
  } catch {
    accessToken = null;
  }
  if (!accessToken) return { ...base, code: "ACCOUNT_AUTH_REQUIRED" };

  const hosts = new Map<string, AccountPreviewHostConnection>();
  for (const connection of connections) {
    if (!hosts.has(connection.offer.serverId)) hosts.set(connection.offer.serverId, connection);
  }
  const associated: string[] = [];
  const grants: AccountPreviewGrant[] = [];
  const failures: AccountPreviewRestoreFailure[] = [];
  const restoredHosts: string[] = [];
  for (const host of hosts.values()) {
    if (targetServerId && host.offer.serverId !== targetServerId) continue;
    const serverId = host.offer.serverId;
    for (const connection of connections.filter(
      (candidate) => candidate.offer.serverId === serverId,
    )) {
      try {
        await deps.transport.associate({
          offer: connection.offer,
          credential: connection.credential,
          accessToken,
        });
        associated.push(connection.connectionId);
      } catch (error) {
        failures.push({ serverId, code: boundedRestoreFailureCode(error) });
      }
    }
    try {
      const restored = await deps.transport.restore({ offer: host.offer, accessToken });
      restoredHosts.push(serverId);
      for (const grant of restored) grants.push({ ...grant, serverId });
    } catch (error) {
      failures.push({ serverId, code: boundedRestoreFailureCode(error) });
    }
  }
  if (restoredHosts.length > 0) {
    try {
      await deps.storeGrants(grants, restoredHosts);
    } catch (error) {
      return {
        associated,
        grants: [],
        restoredHosts: [],
        failures,
        code: boundedRestoreFailureCode(error),
      };
    }
  }
  return { associated, grants, restoredHosts, failures, code: null };
}

export interface AccountPreviewRestoreController {
  /**
   * Re-run restoration. A call while a run is in flight coalesces into one more
   * run after it, so a daemon restart that lands mid-run is still re-applied.
   */
  sync(): Promise<AccountPreviewRestoreRun | null>;
  close(): void;
}

/**
 * Re-restoration trigger. The host keeps restored app-only grants in memory only,
 * so a daemon restart drops them; the client calls `sync()` again on every host
 * reconnect (and can call it eagerly). Runs are serialized and a request that
 * arrives during a run is not lost.
 */
export function createAccountPreviewRestore(
  deps: AccountPreviewRestoreDependencies,
): AccountPreviewRestoreController {
  let closed = false;
  let rerun = false;
  let current: Promise<AccountPreviewRestoreRun> | null = null;
  async function loop(): Promise<AccountPreviewRestoreRun> {
    let run: AccountPreviewRestoreRun;
    do {
      rerun = false;
      run = await runAccountPreviewRestore(deps);
      if (closed) break;
    } while (rerun);
    return run;
  }
  return {
    sync() {
      if (closed) return Promise.resolve(null);
      rerun = true;
      current ??= loop().finally(() => {
        current = null;
      });
      return current;
    },
    close() {
      closed = true;
    },
  };
}
