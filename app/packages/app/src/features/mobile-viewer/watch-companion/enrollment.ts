// What the iPhone hands the Apple Watch so it can reach the computer on its own, as a limited
// device of that computer (ADR-0426, toggles below), through the relay when away. The phone asks
// the computer for a one-use invitation, as for any other device, and passes only that code and the
// computer's public pairing offer to the Watch. The Watch makes and keeps its own signing key; no
// host credential, provider key or phone secret is in this message.
import type { RemoteOffer } from "@getpaseo/protocol/remote-access";

/** The Watch can list Bots and jobs, send and stop work, and ask for a call grant. Nothing else. */
export const WATCH_DEVICE_TOGGLES = ["chats.read", "chats.send", "watch.calls"] as const;
export const WATCH_DEVICE_LABEL = "Apple Watch";

/** The Watch's copy: the offer's public fields and the one-use code, and nothing more. */
export interface WatchEnrollment {
  version: 1;
  code: string;
  serverId: string;
  daemonPublicKeyB64: string;
  relayEndpoint: string;
  relayUseTls: boolean;
}

export type WatchEnrollmentFailure =
  /** The computer is older than this feature, or the Watch call toggle is off for it. */
  "HOST_UNSUPPORTED" | "ENROLLMENT_UNAVAILABLE";

export interface WatchEnrollmentDeps {
  serverId: string;
  /** Whether the computer advertises `features.watchCalls` and `features.deviceToggles`. */
  hostSupports(): boolean;
  /** The existing owner approval for a limited device. The computer decides who may ask. */
  approve(input: {
    label: string;
    toggles: readonly string[];
  }): Promise<{ code: string; offer: RemoteOffer }>;
}

export async function createWatchEnrollment(
  deps: WatchEnrollmentDeps,
): Promise<
  { ok: true; enrollment: WatchEnrollment } | { ok: false; error: WatchEnrollmentFailure }
> {
  if (!deps.hostSupports()) return { ok: false, error: "HOST_UNSUPPORTED" };
  try {
    const { code, offer } = await deps.approve({
      label: WATCH_DEVICE_LABEL,
      toggles: WATCH_DEVICE_TOGGLES,
    });
    // The Watch must open the connection the offer names, not another one.
    if (offer.serverId !== deps.serverId || !/^\d{6}$/.test(code))
      return { ok: false, error: "ENROLLMENT_UNAVAILABLE" };
    return {
      ok: true,
      enrollment: {
        version: 1,
        code,
        serverId: offer.serverId,
        daemonPublicKeyB64: offer.daemonPublicKeyB64,
        relayEndpoint: offer.relayEndpoint,
        relayUseTls: offer.relayUseTls,
      },
    };
  } catch {
    return { ok: false, error: "ENROLLMENT_UNAVAILABLE" };
  }
}
