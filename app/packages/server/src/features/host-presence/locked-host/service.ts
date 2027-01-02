import type { BoundedLockObservation, LockObservationSnapshot } from "./observation.js";

export const LOCKED_HOST_DENIED_CODE = "LOCKED_HOST_REMOTE_DISABLED" as const;

export class LockedHostRefusedError extends Error {
  readonly code = LOCKED_HOST_DENIED_CODE;

  constructor() {
    super(
      "The host is locked and locked-host remote sessions are disabled. Enable locked-host on the host to run this remotely.",
    );
    this.name = "LockedHostRefusedError";
  }
}

export interface LockedHostState {
  enabled: boolean;
  locked: boolean;
  observedAt: number | null;
}

export interface LockedHostDecision {
  enabled: boolean;
  locked: boolean;
  /** True when the host must run the prompt unattended. */
  unattended: boolean;
}

export interface LockedHostServiceDependencies {
  readEnabled: () => boolean;
  /** Only installed macOS hosts support native lock-screen control. */
  readDesktopEnabled?: () => boolean;
  /** Windows can gain or lose the support while running; absent means it never changes. */
  desktopSupported?: () => boolean;
  observation: BoundedLockObservation;
}

/**
 * Host-owned admission for remote prompts arriving while the OS may be locked.
 *
 * Local (non-remote) callers are never gated. A remote caller is refused while the
 * host is positively observed locked and the opt-in is off. When the opt-in is on,
 * the prompt is allowed and flagged unattended so the existing provider/Hub
 * fail-closed paths apply; this service adds no parallel bypass.
 */
export class LockedHostService {
  // A desktop capture must not become allowed merely because a lock observation ages out.
  // Only an explicit unlock clears a lock already reported by the local host.
  private desktopLocked = false;

  constructor(private readonly dependencies: LockedHostServiceDependencies) {}

  state(): LockedHostState {
    const snapshot = this.dependencies.observation.snapshot();
    return { enabled: this.dependencies.readEnabled(), ...snapshot };
  }

  /** Local owner HTTP only: keep the previous strict server_info shape intact. */
  ownerState(): LockedHostState & { desktopEnabled?: boolean } {
    return {
      ...this.state(),
      ...(this.supportsDesktop()
        ? { desktopEnabled: this.dependencies.readDesktopEnabled!() }
        : {}),
    };
  }

  observe(input: { locked: boolean; observedAt?: number }): void {
    this.dependencies.observation.observe(input);
    this.desktopLocked = input.locked;
  }

  allowsRemoteDesktop(isRemote: boolean): boolean {
    // Hosts without native macOS control support retain their previous view policy.
    return (
      !isRemote ||
      !this.desktopLocked ||
      (this.supportsDesktop() ? this.allowsLockedDesktopControl() : this.dependencies.readEnabled())
    );
  }

  /** A lock was reported, whether or not it keeps anything from being shown. */
  lockObserved(): boolean {
    return this.desktopLocked;
  }

  /** A lock was reported and this host cannot show or control its screen while locked. */
  lockBlocksDesktop(): boolean {
    return this.desktopLocked && !this.allowsLockedDesktopControl();
  }

  allowsRemoteDesktopInput(isRemote: boolean): boolean {
    return !isRemote || !this.desktopLocked || this.allowsLockedDesktopControl();
  }

  allowsLockedDesktopControl(): boolean {
    return this.supportsDesktop() && this.dependencies.readDesktopEnabled!() === true;
  }

  private supportsDesktop(): boolean {
    return (
      this.dependencies.readDesktopEnabled !== undefined &&
      this.dependencies.desktopSupported?.() !== false
    );
  }

  admitRemotePrompt(isRemote: boolean): LockedHostDecision {
    const enabled = this.dependencies.readEnabled();
    const snapshot: LockObservationSnapshot = this.dependencies.observation.snapshot();
    if (isRemote && snapshot.locked && !enabled) throw new LockedHostRefusedError();
    return { enabled, locked: snapshot.locked, unattended: isRemote && snapshot.locked && enabled };
  }
}
