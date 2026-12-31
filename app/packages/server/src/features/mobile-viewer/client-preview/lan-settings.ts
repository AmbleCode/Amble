import { networkInterfaces } from "node:os";
import { z } from "zod";
import {
  previewLanSelection,
  selectedPreviewLan,
  type PreviewLanSelection,
} from "./direct-network.js";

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
export class PreviewLanSettings {
  private withdrawn = false;
  private saving = false;
  private readonly initial: Selection | undefined;
  readonly locked: boolean;
  constructor(
    private readonly deps: {
      read(): Selection | undefined;
      ownerLanSelection?(): PreviewLanSelection | null;
      save(input: Selection): void;
      withdraw(): Promise<void>;
      available(): boolean;
      /** The operating system firewall would stop a listener. */
      blocked?(): boolean;
      environment: NodeJS.ProcessEnv;
      interfaces?: typeof networkInterfaces;
    },
  ) {
    this.initial = deps.read();
    this.locked = [
      "LYRE_PREVIEW_LAN_INTERFACE",
      "LYRE_PREVIEW_LAN_ADDRESS",
      "LYRE_PREVIEW_LAN_PORT",
    ].some((key) => deps.environment[key] !== undefined);
  }
  selection(interfaces?: ReturnType<typeof networkInterfaces>): PreviewLanSelection | null {
    if (this.withdrawn) return null;
    const inherited = this.initial === undefined ? this.deps.ownerLanSelection?.() : null;
    let selected: PreviewLanSelection | null = null;
    if (this.initial?.enabled) selected = this.initial;
    else if (inherited) selected = { ...inherited, port: 6791 };
    if (this.locked) selected = previewLanSelection(this.deps.environment);
    if (selected) selectedPreviewLan(selected, interfaces ?? this.interfaces());
    return selected;
  }
  async start<T extends { close(): Promise<void> }>(
    bind: (selection: PreviewLanSelection) => Promise<T>,
  ): Promise<T | null> {
    const selection = this.selection();
    if (!selection || this.deps.blocked?.()) return null;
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
  state() {
    const interfaces = this.interfaces();
    const choices: { interfaceName: string; address: string }[] = [];
    for (const [interfaceName, entries] of Object.entries(interfaces)) {
      for (const entry of entries ?? []) {
        try {
          const choice = { interfaceName, address: entry.address };
          selectedPreviewLan(choice, interfaces);
          choices.push(choice);
        } catch {
          /* Ineligible interfaces are not offered. */
        }
      }
    }
    let effective: PreviewLanSelection | null = null;
    let code: string | undefined;
    try {
      effective = this.selection(interfaces);
    } catch {
      code = "PREVIEW_ACCESS_UNAVAILABLE";
    }
    const rawSaved = this.deps.read();
    const saved =
      rawSaved ??
      (effective
        ? { enabled: true as const, ...effective, port: effective.port ?? 6791 }
        : { enabled: false as const });
    const active = !this.withdrawn && this.deps.available();
    const inactive = this.inactive(effective, active);
    if (inactive) code = "PREVIEW_ACCESS_UNAVAILABLE";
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
      locked: this.locked,
      active,
      restartRequired:
        this.withdrawn ||
        inactive === "restart" ||
        (!this.locked &&
          rawSaved !== undefined &&
          JSON.stringify(saved) !== JSON.stringify(this.initial)),
      code,
    };
  }
  validate(input: unknown) {
    if (this.locked || this.saving) throw new Error("PREVIEW_ACCESS_DENIED");
    const selected = Input.parse(input);
    if (selected.enabled) selectedPreviewLan(selected, this.interfaces());
    return selected;
  }
  async save(input: unknown) {
    const selected = this.validate(input);
    if (JSON.stringify(selected) === JSON.stringify(this.deps.read())) return this.state();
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
}
