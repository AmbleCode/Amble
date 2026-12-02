export interface WebAccessState {
  enabled: boolean;
}

/** Host-local setup detail; the paired-client projection remains permission-only. */
export interface LocalWebAccessState extends WebAccessState {
  relayConfigured: boolean;
}

export interface WebAccessServiceDependencies {
  /** Host-owned opt-in. Defaults on when the owner never stored a choice. */
  readEnabled: () => boolean;
  /** Whether the client-mutable relay config currently allows the relay. */
  readRelayConfigEnabled: () => boolean;
  /** Enables the existing mutable relay setting; launch overrides may refuse. */
  enableRelay: () => void;
  /** Reconciles the live relay transport with the effective relay permission. */
  setRelayEnabled: (enabled: boolean) => void;
  /** Persists the host-owned choice. */
  saveEnabled: (enabled: boolean) => void;
}

/**
 * Host-owned "disconnect from the web" gate for the relay.
 *
 * The relay is allowed only when the host owner has web access on AND the
 * client-mutable relay config allows it. Turning web access off stops the relay
 * transport and withdraws off-LAN relay reachability (pairing offers, preview
 * offers and the account host directory), leaving LAN untouched. Because the
 * gate is AND-ed with the mutable config, a paired client that flips
 * `relay.enabled` back on cannot restore reachability while the gate is off.
 */
export class WebAccessService {
  constructor(private readonly dependencies: WebAccessServiceDependencies) {}

  state(): WebAccessState {
    return { enabled: this.dependencies.readEnabled() };
  }

  localState(): LocalWebAccessState {
    return { ...this.state(), relayConfigured: this.dependencies.readRelayConfigEnabled() };
  }

  requireInvitationRelay(): void {
    if (!this.relayAllowed()) throw new Error("WEB_ACCESS_UNAVAILABLE");
  }

  /** Effective relay permission: host opt-in AND the mutable relay config. */
  relayAllowed(): boolean {
    return this.dependencies.readEnabled() && this.dependencies.readRelayConfigEnabled();
  }

  /** Reconcile the live relay transport with the current gate. */
  apply(): void {
    this.dependencies.setRelayEnabled(this.relayAllowed());
  }

  setEnabled(enabled: boolean): WebAccessState {
    // An explicit local enable is connection setup as well as owner permission.
    // Apply the transport config first: if saving the owner gate then fails, an
    // existing owner block still keeps the relay off. Reads never enable it.
    if (enabled && !this.dependencies.readRelayConfigEnabled()) {
      this.dependencies.enableRelay();
      if (!this.dependencies.readRelayConfigEnabled()) throw new Error("WEB_ACCESS_UNAVAILABLE");
    }
    this.dependencies.saveEnabled(enabled);
    this.apply();
    return this.state();
  }
}
