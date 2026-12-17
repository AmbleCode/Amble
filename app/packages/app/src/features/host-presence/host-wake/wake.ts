import {
  createWakeAccountGate,
  type WakeAccountGate,
  type WakeAccountReader,
  type WakeSessionCurrent,
} from "./account-gate";
import { createWakeGrantCache, type WakeGrantCache } from "./grant-cache";
import { accountSessionCurrent, readSignedInAccount } from "./signed-in";
import { createHostWakeTrigger, type HostWakeTrigger } from "./trigger";
import type { WakeSender } from "./sender-base";
import { createPlatformWakeSender } from "./wake-sender";

export interface HostWakeComposition {
  readonly trigger: HostWakeTrigger;
  readonly account: WakeAccountGate;
  readonly grants: WakeGrantCache;
}

/**
 * Compose the client wake capability: the account-owner sign-in gate, the
 * cached grant and the platform sender. The caller owns refreshing `account`
 * and `grants` during an online sync (`account.sync()`, `grants.apply(hostGrant)`);
 * the trigger only reads the caches so waking works while the host is offline.
 */
export function createHostWake(
  options: {
    readonly sender?: WakeSender;
    readonly readAccount?: WakeAccountReader;
    readonly sessionCurrent?: WakeSessionCurrent;
    readonly now?: () => number;
    readonly cooldownMs?: number;
    readonly timeoutMs?: number;
    readonly retryDelaysMs?: readonly number[];
    readonly reconnectWaitMs?: number;
    readonly prepare?: (signal: AbortSignal) => Promise<void>;
  } = {},
): HostWakeComposition {
  const account = createWakeAccountGate({
    read: options.readAccount ?? readSignedInAccount,
    isCurrent: options.sessionCurrent ?? accountSessionCurrent,
  });
  const grants = createWakeGrantCache();
  const trigger = createHostWakeTrigger({
    readGrant: () => grants.read(),
    sender: options.sender ?? createPlatformWakeSender(),
    account,
    ...(options.prepare ? { prepare: options.prepare } : {}),
    ...(options.now ? { now: options.now } : {}),
    ...(options.cooldownMs === undefined ? {} : { cooldownMs: options.cooldownMs }),
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    ...(options.retryDelaysMs === undefined ? {} : { retryDelaysMs: options.retryDelaysMs }),
    ...(options.reconnectWaitMs === undefined ? {} : { reconnectWaitMs: options.reconnectWaitMs }),
  });
  return { trigger, account, grants };
}
