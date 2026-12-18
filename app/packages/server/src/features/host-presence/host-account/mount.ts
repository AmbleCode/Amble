import { createHostAccountClient } from "../../../integrations/supabase/host-account.js";
import { resolveHostAccountLaunch } from "./config.js";
import { getOrCreateHostAccountId } from "./host-id.js";
import {
  createHostAccountRefresher,
  type HostAccountClientLike,
  type HostAccountLease,
  type HostAccountRefresher,
} from "./refresher.js";

/** The slice of `ManagedAiLeaseAuthorization` the headless account loop writes to. */
export interface HostAccountTokenSink {
  install(raw: unknown, ttlMs?: number): boolean;
  clear(): void;
}

export interface MountHostAccountOptions {
  env: NodeJS.ProcessEnv;
  paseoHome: string;
  accountAccess?: { projectUrl: string; publishableKey: string };
  /** Receives the verified paid lease, or null; wired to the preview entitlement. */
  applyLease(lease: HostAccountLease | null): void;
  /** The account service answered that the account is Free. */
  applyFree?(): void;
  /** In-process holder of the host owner account's bearer (never a client or agent value). */
  tokens: HostAccountTokenSink;
  logger?: { warn(bindings: Record<string, unknown>, message: string): void };
  /** Test seam. */
  createClient?(config: {
    projectUrl: string;
    publishableKey: string;
    email: string;
    password: string;
  }): HostAccountClientLike;
}

/**
 * Starts the operator-configured headless account loop. Inert (returns null) unless account
 * access and both launch credentials are present. The bearer it obtains goes only into
 * `tokens`, which is how the host Cloud entitlement gate reads the add-on; it is cleared when
 * the session ends or the loop closes.
 */
export function mountHostAccount(options: MountHostAccountOptions): HostAccountRefresher | null {
  const launch = resolveHostAccountLaunch(options.env);
  if (!launch || !options.accountAccess) return null;
  const config = { ...options.accountAccess, email: launch.email, password: launch.password };
  const client = options.createClient?.(config) ?? createHostAccountClient(config);
  const refresher = createHostAccountRefresher({
    client,
    hostId: getOrCreateHostAccountId(options.paseoHome),
    apply: options.applyLease,
    applyFree: options.applyFree,
    authorize(access) {
      if (access === null) options.tokens.clear();
      else if (!options.tokens.install(access)) options.tokens.clear();
    },
    logger: options.logger,
  });
  refresher.start();
  return refresher;
}
