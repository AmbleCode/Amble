import type { HostDirectoryStatus } from "@getpaseo/protocol/host-directory";
import type { RemoteOffer } from "@getpaseo/protocol/remote-access";
import {
  ACCOUNT_AUTH_REQUIRED_CODE,
  DIRECTORY_UNAVAILABLE_CODE,
  ACCOUNT_ACCESS_SETUP_REQUIRED_CODE,
  decideRestore,
  unavailableRestoreDecision,
  type RestoreDecision,
  type SavedHostIdentity,
} from "./restore-decision";

/**
 * Runs the restoration decision through the existing admission seam. Everything
 * that touches the network or the host registry is injected, so the same code
 * path is exercised by tests without an account, a relay or a daemon.
 *
 * The only offers this function ever enrolls are the bounded offers the
 * directory decision selected. It never accepts a caller-supplied offer, so no
 * caller can widen restoration beyond what the account already owns.
 */

export interface DeviceRestoreFailure {
  serverId: string;
  /** Bounded diagnostic code; raw transport or provider text is never surfaced. */
  code: string;
}

export interface DeviceRestoreRun {
  decision: RestoreDecision;
  restored: string[];
  failures: DeviceRestoreFailure[];
  /** Bounded reason the run could not attempt enrollment, else null. */
  code: string | null;
}

export interface DeviceRestoreDependencies {
  /** The existing account host directory reader. Never a second directory. */
  readDirectory(action: "status" | "refresh"): Promise<HostDirectoryStatus>;
  /** Hosts already saved on this device, from the existing host registry. */
  savedHosts(): readonly SavedHostIdentity[];
  /** The account this device is restoring for, or null when signed out. */
  accountUserId: string | null;
  /** The live account bearer, or null when this platform cannot expose one. */
  getAccessToken(): Promise<string | null>;
  /** Main-owned admission on Electron; this capability never accepts a bearer. */
  enrollAuthenticated?(offer: RemoteOffer): Promise<unknown>;
  /** Retire a run when its account, bridge or owning surface changes. */
  isCurrent?(): boolean;
  /** The existing owner admission: `HostRuntimeStore.enrollAccountHost`. */
  enroll(input: { offer: RemoteOffer; accessToken: string }): Promise<unknown>;
  now?(): number;
}

export function boundedRestoreFailureCode(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  return /^[A-Z][A-Z0-9_]{2,63}$/.test(message) ? message : "DEVICE_RESTORE_FAILED";
}

export async function runDeviceRestore(deps: DeviceRestoreDependencies): Promise<DeviceRestoreRun> {
  const current = () => deps.isCurrent?.() !== false;
  const signedOut = (): DeviceRestoreRun => ({
    decision: {
      phase: "signed-out",
      code: ACCOUNT_AUTH_REQUIRED_CODE,
      restore: [],
      withhold: [],
      alreadyLinked: [],
    },
    restored: [],
    failures: [],
    code: ACCOUNT_AUTH_REQUIRED_CODE,
  });
  if (deps.accountUserId === null || !current()) return signedOut();
  let status: HostDirectoryStatus;
  try {
    status = await deps.readDirectory("refresh");
  } catch {
    return {
      decision: unavailableRestoreDecision(),
      restored: [],
      failures: [],
      code: DIRECTORY_UNAVAILABLE_CODE,
    };
  }
  if (!current()) return signedOut();
  const decision = decideRestore({
    status,
    savedHosts: deps.savedHosts(),
    accountUserId: deps.accountUserId,
    now: deps.now?.(),
  });
  const base = { decision, restored: [], failures: [] as DeviceRestoreFailure[] };
  if (decision.restore.length === 0) {
    // A phase that already carries a code (signed out, unconfigured) is reported
    // as-is; a healthy directory with nothing to restore reports no code.
    return { ...base, code: decision.code };
  }
  let accessToken: string | null = null;
  if (!deps.enrollAuthenticated) {
    try {
      accessToken = await deps.getAccessToken();
    } catch {
      accessToken = null;
    }
  }
  if (!current()) return signedOut();
  if (!deps.enrollAuthenticated && !accessToken) {
    // An older desktop bridge cannot enroll without a renderer bearer. Keep
    // that capability unavailable; never expose Main's token as a fallback.
    return {
      ...base,
      code:
        deps.accountUserId === null
          ? ACCOUNT_AUTH_REQUIRED_CODE
          : ACCOUNT_ACCESS_SETUP_REQUIRED_CODE,
    };
  }
  const restored: string[] = [];
  const failures: DeviceRestoreFailure[] = [];
  for (const target of decision.restore) {
    if (!current()) return signedOut();
    try {
      if (deps.enrollAuthenticated) await deps.enrollAuthenticated(target.offer);
      else await deps.enroll({ offer: target.offer, accessToken: accessToken! });
      if (!current()) return signedOut();
      restored.push(target.offer.serverId);
    } catch (error) {
      if (!current()) return signedOut();
      failures.push({ serverId: target.offer.serverId, code: boundedRestoreFailureCode(error) });
    }
  }
  return { decision, restored, failures, code: null };
}

const withholdReasonLabels: Record<string, string> = {
  expired: "no current directory entry",
  "key-changed": "a saved connection uses a different key",
  "unverified-identity": "a saved connection could not be verified",
  "different-account": "they belong to a different account",
};

/**
 * Bounded, user-facing summary of a run. It repeats only diagnostic codes, host
 * ids and reasons, never a key, a token or raw transport text, so a surface can
 * render it without a leak review.
 */
export function describeDeviceRestore(run: DeviceRestoreRun): {
  message: string;
  code: string | null;
} {
  const code = run.code ?? run.decision.code;
  if (run.code === DIRECTORY_UNAVAILABLE_CODE || run.decision.phase === "unavailable") {
    return {
      message:
        "Account restoration is unavailable. Nothing was restored; saved connections are unchanged.",
      code: run.code ?? DIRECTORY_UNAVAILABLE_CODE,
    };
  }
  if (run.decision.phase === "signed-out") {
    return { message: "Sign in to restore the computers on this account.", code };
  }
  if (run.decision.phase === "unconfigured") {
    return { message: "Account discovery is not configured for this build.", code };
  }
  if (run.code) {
    return {
      message: "Account computers could not be restored on this device yet.",
      code,
    };
  }
  const withheld = run.decision.withhold;
  const restored =
    run.restored.length === 0
      ? "No account computers were restored."
      : `Restored ${run.restored.length} ${run.restored.length === 1 ? "computer" : "computers"} from your account.`;
  const held = withheld.length
    ? ` ${withheld.length} ${
        withheld.length === 1 ? "computer was" : "computers were"
      } withheld: ${[...new Set(withheld.map((host) => withholdReasonLabels[host.reason] ?? "review"))].join("; ")}.`
    : "";
  return { message: `${restored}${held}`, code };
}
