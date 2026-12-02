import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";
import { OWNER_OVERLAY_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { isSharedRangeOverlayAddress } from "@getpaseo/protocol/remote-access";
import {
  OwnerOverlayAdapterRequestSchema,
  type OwnerOverlayAdapterChoice,
  type OwnerOverlayAdapterState,
} from "@getpaseo/protocol/owner-overlay";
import {
  DEFAULT_OWNER_OVERLAY_PORT,
  allowsOwnerOverlayPeer,
  defaultOverlayNetwork,
  overlayNetworkCandidates,
  ownerOverlayAdapters,
  ownerOverlayOptIn,
  selectedOwnerOverlay,
  type OwnerOverlaySelection,
} from "./overlay-network.js";
import { createOwnerLanRearm } from "./owner-lan-rearm.js";
import type { OwnerOverlayStore } from "./owner-overlay-store.js";

type Interfaces = Record<string, NetworkInterfaceInfo[] | undefined>;
const OVERLAY_PREVIEW_PORT = 6791;

export interface OwnerOverlayListener {
  available(): boolean;
  endpoint: { address: string; port: number };
  close(): Promise<unknown>;
}

export interface OwnerOverlayPreviewPolicy {
  validate(selection: OwnerOverlaySelection): { address: string };
  allowsPeer(
    selection: OwnerOverlaySelection,
    local: string | undefined,
    remote: string | undefined,
  ): boolean;
}

/** What the composition supplies to open the two overlay listeners. */
export interface OwnerOverlayDoors<Preview extends { available(): boolean; endpoint: unknown }> {
  listen(selection: OwnerOverlaySelection, onClose: () => void): Promise<OwnerOverlayListener>;
  preview(
    selection: OwnerOverlaySelection,
    policy: OwnerOverlayPreviewPolicy | undefined,
  ): Promise<Preview & { close(): Promise<unknown> }>;
  /** A route appeared or went away: connected clients re-read server_info. */
  changed(): void;
}

const chosenPolicy: OwnerOverlayPreviewPolicy = {
  validate: (selection) => selectedOwnerOverlay({ ...selection, chosen: true }),
  allowsPeer: (selection, local, remote) =>
    allowsOwnerOverlayPeer({ ...selection, chosen: true }, local, remote),
};

type Choice = OwnerOverlayAdapterChoice | null | "unreadable";

/**
 * Owns the overlay reconnect door: the Owner's opt-in, the adapter they chose (or automatic
 * Tailscale/WireGuard detection), both listeners, and reopening them after sleep or a network
 * change. Consent and the adapter are captured at host start; a later change applies on restart.
 * A chosen adapter that goes away is waited for. Another adapter is never substituted.
 */
export function createOwnerOverlayHost<
  Preview extends { available(): boolean; endpoint: unknown },
>(deps: {
  store: OwnerOverlayStore;
  /** The persisted opt-in. Off unless the Owner turned it on. */
  consent: () => boolean;
  environment: NodeJS.ProcessEnv;
  identity: { serverId: string; daemonPublicKeyB64: string };
  /** Adapters that Nearby (LAN) access currently uses; they cannot also be the VPN. */
  nearbyInterfaces: () => string[];
  /** Addresses the Nearby listeners are bound to now, which can lag the current selection. */
  nearbyAddresses?: () => Array<string | undefined>;
  logger: { warn(context: object, message: string): void };
  interfaces?: () => Interfaces;
  rearmIntervalMs?: number;
}) {
  const interfaces = deps.interfaces ?? networkInterfaces;
  const readChoice = (): Choice => {
    try {
      return deps.store.read();
    } catch {
      deps.logger.warn(
        { code: "OWNER_OVERLAY_ADAPTER_UNREADABLE" },
        "Saved overlay adapter choice is unreadable; choose the adapter again",
      );
      return "unreadable";
    }
  };
  const configured = () => ownerOverlayOptIn(deps.environment) || deps.consent();
  const requested = configured();
  const started = readChoice();
  let current = started;
  const changedSinceStart = () => JSON.stringify(current) !== JSON.stringify(started);

  let listener: OwnerOverlayListener | undefined;
  let preview: (Preview & { close(): Promise<unknown> }) | undefined;
  let doors: OwnerOverlayDoors<Preview> | undefined;
  let pinnedAddress: string | undefined;
  let closed = false;
  let saving = false;

  /** The network this host run may bind. Throws while it is absent or not eligible. */
  function resolve(table: Interfaces = interfaces()): OwnerOverlaySelection {
    if (started === "unreadable") throw new Error("OWNER_OVERLAY_ADAPTER_UNREADABLE");
    if (started) {
      const selection = { ...started, port: DEFAULT_OWNER_OVERLAY_PORT, chosen: true };
      selectedOwnerOverlay(selection, table);
      return selection;
    }
    // Automatic detection stays on the address it first bound; adapter names such as utun
    // can be renumbered, but another network's address is never substituted.
    const candidates = overlayNetworkCandidates(table);
    const found = pinnedAddress
      ? candidates.find((item) => item.address === pinnedAddress)
      : candidates[0];
    if (!found) throw new Error("OWNER_OVERLAY_UNAVAILABLE");
    return { ...found, port: DEFAULT_OWNER_OVERLAY_PORT };
  }

  function unavailableCode(): string {
    if (started === "unreadable") return "OWNER_OVERLAY_ADAPTER_UNREADABLE";
    if (!started) return "OWNER_OVERLAY_UNAVAILABLE";
    try {
      resolve();
      return "OWNER_OVERLAY_UNAVAILABLE";
    } catch (error) {
      return error instanceof Error && error.message === "OWNER_OVERLAY_NETWORK_OVERLAP"
        ? error.message
        : "OWNER_OVERLAY_ADAPTER_UNAVAILABLE";
    }
  }

  function closePreview() {
    const open = preview;
    preview = undefined;
    return open?.close().catch(() => undefined);
  }

  async function bind(): Promise<boolean> {
    if (closed || !doors) return false;
    try {
      const selection = resolve();
      const opened = await doors.listen(selection, () => {
        listener = undefined;
        void closePreview();
        if (closed) return;
        doors?.changed();
        rearm.schedule();
      });
      if (closed) {
        await opened.close();
        return false;
      }
      listener = opened;
      pinnedAddress = selection.address;
      // The encrypted direct preview listener on the same adapter. A failure keeps the relay
      // offer and changes no other preview behavior.
      try {
        preview = await doors.preview(
          { ...selection, port: OVERLAY_PREVIEW_PORT },
          selection.chosen ? chosenPolicy : undefined,
        );
      } catch (error) {
        deps.logger.warn(
          { code: "PREVIEW_OVERLAY_UNAVAILABLE", cause: (error as NodeJS.ErrnoException).code },
          "Owner overlay preview listener is unavailable",
        );
      }
      doors.changed();
      return true;
    } catch (error) {
      deps.logger.warn(
        { code: unavailableCode(), cause: (error as NodeJS.ErrnoException).code },
        "Owner overlay listener is unavailable",
      );
      return false;
    }
  }

  const rearm = createOwnerLanRearm({
    // Keep waiting (throw) while the Owner has turned it off or chosen another adapter for the
    // next start, and while the network is absent.
    selection: () => {
      if (!configured() || changedSinceStart()) throw new Error("OWNER_OVERLAY_UNAVAILABLE");
      return resolve();
    },
    start: bind,
    ...(deps.rearmIntervalMs ? { intervalMs: deps.rearmIntervalMs } : {}),
  });

  const restartRequired = () => requested && configured() && changedSinceStart();

  function adapterState(code?: string): OwnerOverlayAdapterState {
    const reported =
      code ?? (current === "unreadable" ? "OWNER_OVERLAY_ADAPTER_UNREADABLE" : undefined);
    return {
      adapters: ownerOverlayAdapters(interfaces()).slice(0, 256),
      selected: current === "unreadable" ? null : current,
      restartRequired: restartRequired(),
      ...(reported ? { code: reported } : {}),
    };
  }

  function offer() {
    return listener?.available()
      ? { kind: OWNER_OVERLAY_EMIT, ...deps.identity, endpoint: listener.endpoint }
      : null;
  }

  return {
    offer,
    /**
     * The `lyre.owner.ready` value. Earlier clients reject a non-100.64/10 address there, so a
     * private VPN route is left out (neither learned nor withdrawn) and travels in server_info.
     */
    readyOffer() {
      const value = offer();
      return value && !isSharedRangeOverlayAddress(value.endpoint.address) ? undefined : value;
    },
    previewEndpoint(): Preview["endpoint"] | undefined {
      return preview?.available() ? preview.endpoint : undefined;
    },
    state() {
      const applied = requested;
      if (!configured())
        return { enabled: false, active: false, code: "OWNER_OVERLAY_DISABLED", applied };
      if (!listener) return { enabled: true, active: false, code: unavailableCode(), applied };
      return { enabled: true, active: listener.available(), applied };
    },
    /** The adapter shown in connection settings: the chosen one, even while it is absent. */
    network(table: Interfaces) {
      if (current && current !== "unreadable") return { ...current };
      return defaultOverlayNetwork(table);
    },
    restartRequired,
    /** Adapters the Owner named as a VPN. Nearby (LAN) access never uses them. */
    reservedInterfaces(): string[] {
      const names = [current, requested ? started : null].flatMap((choice) =>
        choice && choice !== "unreadable" ? [choice.interfaceName] : [],
      );
      return [...new Set(names)];
    },
    /** Owner only: the caller authorizes. Choosing an adapter never turns reconnect on. */
    async request(raw: unknown): Promise<OwnerOverlayAdapterState> {
      const input = OwnerOverlayAdapterRequestSchema.parse(raw);
      if ("list" in input) return adapterState();
      if (saving) throw new Error("OWNER_OVERLAY_DENIED");
      if (input.adapter) {
        try {
          selectedOwnerOverlay({ ...input.adapter, chosen: true }, interfaces());
        } catch (error) {
          return adapterState((error as Error).message);
        }
        if (
          deps.nearbyInterfaces().includes(input.adapter.interfaceName) ||
          deps.nearbyAddresses?.().includes(input.adapter.address)
        )
          return adapterState("OWNER_OVERLAY_ADAPTER_IN_NEARBY_USE");
      }
      saving = true;
      try {
        await deps.store.write(input.adapter);
        current = input.adapter;
        return adapterState();
      } finally {
        saving = false;
      }
    },
    /** Opens the door when the Owner opted in; waits for the network otherwise. */
    async start(next: OwnerOverlayDoors<Preview>): Promise<void> {
      doors = next;
      if (!requested) return;
      if (!(await bind())) rearm.schedule();
    },
    async close(): Promise<void> {
      closed = true;
      rearm.dispose();
      await listener?.close().catch(() => undefined);
      listener = undefined;
      await closePreview();
    },
  };
}

export type OwnerOverlayHost = ReturnType<typeof createOwnerOverlayHost>;
