import { networkInterfaces } from "node:os";
import { z } from "zod";
import {
  DEFAULT_OWNER_LAN_PORT,
  defaultOwnerLanSelection,
  ownerLanSelection,
  selectedOwnerLan,
  type OwnerLanSelection,
} from "./owner-lan-network.js";
import { defaultOverlayNetwork } from "./overlay-network.js";
const Input = z.discriminatedUnion("enabled", [
  z.object({ enabled: z.literal(false) }).strict(),
  z
    .object({
      enabled: z.literal(true),
      interfaceName: z.string().min(1).max(200),
      address: z.string().min(1).max(45),
      port: z.number().int().min(1).max(65535),
    })
    .strict(),
]);
type Selection = z.infer<typeof Input>;
const OverlayInput = z.object({ enabled: z.boolean() }).strict();
function selectionToConfig(selection: OwnerLanSelection | null): Selection {
  return selection
    ? {
        enabled: true,
        interfaceName: selection.interfaceName,
        address: selection.address,
        port: selection.port ?? DEFAULT_OWNER_LAN_PORT,
      }
    : { enabled: false };
}
export class OwnerLanSettings {
  private withdrawn = false;
  private saving = false;
  private overlaySaving = false;
  private unavailableCode: string | undefined;
  private readonly initial: Selection | undefined;
  readonly locked: boolean;
  constructor(
    private readonly deps: {
      read(): Selection | undefined;
      save(input: Selection): void;
      withdraw(): Promise<void>;
      available(): boolean;
      /** The operating system firewall would stop a listener (windows-firewall.ts). */
      blocked?(): boolean;
      environment: NodeJS.ProcessEnv;
      interfaces?: typeof networkInterfaces;
      /** Overlay reconnect listener state; absent means the feature is off. */
      overlay?: () => { enabled: boolean; active: boolean; code?: string; applied?: boolean };
      /** Persist the overlay reconnect consent; applied on the next host start. */
      saveOverlay?: (enabled: boolean) => void | Promise<void>;
      /** The Owner's VPN adapter choice (ADR-0323). */
      adapters?: {
        network(
          interfaces: ReturnType<typeof networkInterfaces>,
        ): { interfaceName: string; address: string } | null;
        restartRequired(): boolean;
        reservedInterfaces(): string[];
        request(raw: unknown): Promise<unknown>;
      };
    },
  ) {
    this.initial = deps.read();
    this.locked = [
      "LYRE_OWNER_LAN_INTERFACE",
      "LYRE_OWNER_LAN_ADDRESS",
      "LYRE_OWNER_LAN_PORT",
    ].some((key) => deps.environment[key] !== undefined);
  }
  /**
   * The listener was selected but could not bind. Keeps the failure visible in
   * `state()` instead of silently reporting a healthy listener.
   */
  markUnavailable(code: string): void {
    this.unavailableCode = code;
  }
  selection(interfaces?: ReturnType<typeof networkInterfaces>): OwnerLanSelection | null {
    if (this.withdrawn) return null;
    let selected: OwnerLanSelection | null;
    if (this.locked) selected = ownerLanSelection(this.deps.environment);
    // Absence and an explicit `false` are different states: unset adopts the
    // default-on behavior, `false` stays off.
    else if (this.initial === undefined)
      selected =
        this.deps.environment.PASEO_LAN_DISCOVERY === "0"
          ? null
          : defaultOwnerLanSelection((interfaces = this.nearbyInterfaces(interfaces)));
    else selected = this.initial.enabled ? this.initial : null;
    if (selected) selectedOwnerLan(selected, this.nearbyInterfaces(interfaces));
    return selected;
  }
  /**
   * The adapters Nearby access may use. An adapter the Owner named as their VPN is left out,
   * so it is never advertised on or used for first-time pairing.
   */
  nearbyInterfaces(interfaces = this.interfaces()): ReturnType<typeof networkInterfaces> {
    const reserved = this.deps.adapters?.reservedInterfaces() ?? [];
    return Object.fromEntries(
      Object.entries(interfaces).filter(([name]) => !reserved.includes(name)),
    );
  }
  /** Adapter names Nearby access uses now or has saved. */
  usedInterfaceNames(): string[] {
    const stored = this.deps.read();
    let effective: OwnerLanSelection | null = null;
    try {
      effective = this.selection();
    } catch {
      // An absent saved selection is still reported from the stored value below.
    }
    return [
      ...(stored?.enabled && !this.withdrawn ? [stored.interfaceName] : []),
      ...(effective ? [effective.interfaceName] : []),
    ];
  }
  /**
   * The selection a listener may bind now. Throws while the firewall holds it back, so the
   * rearm loop keeps waiting and binds as soon as a rule appears.
   */
  bindableSelection(): OwnerLanSelection | null {
    const selection = this.selection();
    if (selection && this.deps.blocked?.()) throw new Error("OWNER_LAN_FIREWALL");
    return selection;
  }
  async start<T extends { close(): Promise<void> }>(
    bind: (selection: OwnerLanSelection) => Promise<T>,
  ): Promise<T | null> {
    const selection = this.bindableSelection();
    if (!selection) return null;
    const listener = await bind(selection);
    try {
      if (this.selection()) return listener;
    } catch (error) {
      await listener.close();
      throw error;
    }
    await listener.close();
    return null;
  }
  /** Why a selected listener is not running. A restart does not help against the firewall. */
  private inactive(selected: unknown, active: boolean): "firewall" | "restart" | null {
    if (!selected || active) return null;
    return this.deps.blocked?.() ? "firewall" : "restart";
  }
  private interfaces() {
    return (this.deps.interfaces ?? networkInterfaces)();
  }
  /**
   * Detection is always reported; the reconnect listener is off until the owner
   * opts in, and its state is never mixed into nearby eligibility.
   */
  private overlayReport(interfaces: ReturnType<typeof networkInterfaces>) {
    const detected = this.deps.adapters
      ? this.deps.adapters.network(interfaces)
      : defaultOverlayNetwork(interfaces);
    if (!detected) return null;
    return {
      ...detected,
      ...(this.deps.overlay?.() ?? {
        enabled: false,
        active: false,
        code: "OWNER_OVERLAY_DISABLED",
      }),
    };
  }
  private eligibleChoices(
    interfaces: ReturnType<typeof networkInterfaces>,
  ): { interfaceName: string; address: string }[] {
    const choices: { interfaceName: string; address: string }[] = [];
    for (const [interfaceName, entries] of Object.entries(interfaces)) {
      for (const entry of entries ?? []) {
        try {
          const choice = { interfaceName, address: entry.address };
          selectedOwnerLan(choice, interfaces);
          choices.push(choice);
        } catch {
          /* Ineligible interfaces are not offered. */
        }
      }
    }
    return choices;
  }
  private resolveCode(input: {
    effective: OwnerLanSelection | null;
    stored: Selection | undefined;
    defaulted: boolean;
    active: boolean;
    selectionError: boolean;
    inactive: "firewall" | "restart" | null;
  }): string | undefined {
    if (input.inactive === "firewall") return "OWNER_LAN_FIREWALL";
    if (input.selectionError) return "OWNER_LAN_UNAVAILABLE";
    if (input.effective) {
      return input.active ? undefined : (this.unavailableCode ?? "OWNER_LAN_UNAVAILABLE");
    }
    if (this.withdrawn || input.stored?.enabled === false) return "OWNER_LAN_DISABLED";
    if (this.deps.environment.PASEO_LAN_DISCOVERY === "0") return "OWNER_LAN_DISCOVERY_DISABLED";
    if (input.defaulted) return "OWNER_LAN_NO_INTERFACE";
    return undefined;
  }
  state() {
    const all = this.interfaces();
    const interfaces = this.nearbyInterfaces(all);
    const choices = this.eligibleChoices(interfaces);
    const stored = this.deps.read();
    const overlay = this.overlayReport(all);
    let effective: OwnerLanSelection | null = null;
    let selectionError = false;
    try {
      effective = this.selection(interfaces);
    } catch {
      selectionError = true;
    }
    const lockedSelection = this.locked ? ownerLanSelection(this.deps.environment) : null;
    // `stored === undefined` is the never-set state; an explicit `false` is a
    // decision we must report and preserve, never re-derive from a default.
    const defaulted = !this.locked && stored === undefined;
    const saved: Selection = this.locked
      ? selectionToConfig(lockedSelection)
      : (stored ?? selectionToConfig(effective));
    const active = !this.withdrawn && this.deps.available();
    const inactive = this.inactive(effective, active);
    return {
      saved,
      // A saved selection carries `enabled`; the strict wire state allows only these fields, and a
      // remote Owner's whole read fails on any other.
      effective: effective && {
        interfaceName: effective.interfaceName,
        address: effective.address,
        port: effective.port,
      },
      choices,
      overlay,
      locked: this.locked,
      active,
      restartRequired:
        this.withdrawn ||
        inactive === "restart" ||
        (!this.locked && JSON.stringify(stored) !== JSON.stringify(this.initial)) ||
        Boolean(overlay && overlay.applied !== undefined && overlay.applied !== overlay.enabled) ||
        this.deps.adapters?.restartRequired() === true,
      defaulted,
      code: this.resolveCode({ effective, stored, defaulted, active, selectionError, inactive }),
    };
  }
  validate(input: unknown) {
    if (this.locked || this.saving) throw new Error("OWNER_LAN_DENIED");
    const selected = Input.parse(input);
    if (selected.enabled) selectedOwnerLan(selected, this.nearbyInterfaces());
    return selected;
  }
  async save(input: unknown) {
    const selected = this.validate(input);
    this.saving = true;
    try {
      this.deps.save(selected);
      // Withdrawal is fail-closed even if cleanup fails. Re-enabling requires restart.
      this.withdrawn = true;
      await this.deps.withdraw();
      return this.state();
    } finally {
      this.saving = false;
    }
  }
  /** One owner entry point: the on/off consent, or the adapter list and choice. */
  async saveOverlayRequest(raw: unknown): Promise<unknown> {
    if (raw && typeof raw === "object" && "enabled" in raw) return this.saveOverlay(raw);
    if (!this.deps.adapters) throw new Error("OWNER_OVERLAY_DENIED");
    return this.deps.adapters.request(raw);
  }
  /** Persist overlay reconnect consent; the running listener changes on the next start. */
  async saveOverlay(raw: unknown) {
    if (this.deps.saveOverlay === undefined || this.overlaySaving)
      throw new Error("OWNER_OVERLAY_DENIED");
    const input = OverlayInput.parse(raw);
    this.overlaySaving = true;
    try {
      await this.deps.saveOverlay(input.enabled);
      return this.state();
    } finally {
      this.overlaySaving = false;
    }
  }
}
