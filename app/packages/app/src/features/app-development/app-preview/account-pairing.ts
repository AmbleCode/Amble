import { useCallback, useEffect, useState } from "react";
import type { RemoteOffer } from "@getpaseo/protocol/remote-access";
import {
  findAccountPairing,
  pairSavedComputer,
} from "@/features/remote-routes/device-restore/saved-computer-pairing";

const failureMessages: Record<string, string> = {
  OWNER_ACCOUNT_DENIED:
    "The computer didn’t accept your account. Check that it is signed in to the same account.",
  ACCOUNT_AUTH_REQUIRED: "Sign in to your account, then try again.",
  OWNER_ENROLLMENT_UNSAVED_FILES: "Save your open files from that computer first.",
};

export interface AccountPairingAction {
  pairing: boolean;
  /** Why the last attempt failed, in plain words. */
  failure: string | null;
  pair(): void;
}

/** One-button account pairing for the computer a preview runs on, when the account lists it. */
export function useAccountPairing(
  serverId: string,
  enabled: boolean,
  onPaired?: () => void,
): AccountPairingAction | null {
  const [offer, setOffer] = useState<RemoteOffer | null>(null);
  const [pairing, setPairing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    let disposed = false;
    setOffer(null);
    setFailure(null);
    if (!enabled) return;
    void findAccountPairing(serverId)
      .then((found) => {
        if (!disposed) setOffer(found);
        return undefined;
      })
      // Without an account answer the screen keeps its manual pairing action.
      .catch(() => undefined);
    return () => {
      disposed = true;
    };
  }, [serverId, enabled]);
  const pair = useCallback(() => {
    if (!offer) return;
    setPairing(true);
    setFailure(null);
    void pairSavedComputer(offer)
      .then(() => onPaired?.())
      .catch((error: unknown) => {
        const code =
          error instanceof Error ? (error.message.match(/[A-Z][A-Z_]{5,}/)?.[0] ?? "") : "";
        setFailure(
          failureMessages[code] ??
            "Pairing didn’t finish. Check that Amble is running on that computer and try again.",
        );
      })
      .finally(() => setPairing(false));
  }, [offer, onPaired]);
  return offer ? { pairing, failure, pair } : null;
}
