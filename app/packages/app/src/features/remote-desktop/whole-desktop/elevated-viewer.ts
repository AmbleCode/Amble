import type { ElevatedScreenPicture } from "@getpaseo/protocol/desktop-elevated-screen";
import type {
  ElevatedDeviceKeyStore,
  ElevatedServicePins,
} from "@getpaseo/protocol/desktop-elevated-device";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import {
  createElevatedInputController,
  type ElevatedInputController,
  type ElevatedInputStatus,
} from "../remote-app/elevated-input-controller";
import type { RemotePeer } from "../remote-app/signals";

export interface DesktopViewerElevated {
  /** The host's `input-protected` notice. */
  setProtected(value: boolean): void;
  /** Whether a Windows computer reports its screen as locked. */
  setLocked(value: boolean): void;
  /** True when elevated input took the event; the caller then sends nothing else. */
  take(event: StreamInputEvent, madeOn?: number): boolean;
  /** Learns the granted capabilities for a pinned computer; never enrolls. */
  probe(): Promise<void>;
  /** The person asked for lock screen access from this device. */
  requestAccess(): void;
  /** Ctrl+Alt+Del; false unless the host reported the capability for this device. */
  secureAttention(): boolean;
  status(): ElevatedInputStatus;
  onChange(listener: (status: ElevatedInputStatus) => void): () => void;
  /** After the person confirmed the code matches the computer's. */
  confirmEnrollment(): Promise<boolean>;
  cancelEnrollment(): void;
  dispose(): void;
}

/**
 * The controller for one desktop viewer session, or null when it cannot exist:
 * a browser viewer (no device key), a session without the direct channel, or a
 * peer that carries no elevated messages. In every such
 * case nothing about input changes. When it does exist it asks the host nothing
 * until a protected window appears, and the host answering anything but
 * `opened` leaves ordinary input exactly as it was.
 */
export function createDesktopViewerElevated(options: {
  /** This device's identity and approved computers; null where it has none. */
  keys: { store: ElevatedDeviceKeyStore; pins: ElevatedServicePins } | null;
  peer: Pick<RemotePeer, "sendElevated" | "setElevatedHandler">;
  directInput: boolean;
  computerId: string;
  /** True only for one display (the whole virtual screen); read per event. */
  pointerCoversScreen: () => boolean;
  /** Events the controller held and gave back; send them as ordinary input. */
  redeliver: (events: StreamInputEvent[]) => void;
  /** The lock screen picture to draw, or null when there is none. */
  onScreen?: (picture: ElevatedScreenPicture | null) => void;
  /** The service's own word on the lock: true when it says the computer is not locked. */
  onServiceLock?: (unlocked: boolean) => void;
}): DesktopViewerElevated | null {
  const { peer } = options;
  if (!options.keys || !options.directInput || !peer.sendElevated || !peer.setElevatedHandler)
    return null;
  const { store, pins } = options.keys;
  const sendElevated = peer.sendElevated.bind(peer);
  const setHandler = peer.setElevatedHandler.bind(peer);
  const controller: ElevatedInputController = createElevatedInputController({
    store,
    pins,
    computerId: options.computerId,
    transport: {
      send: sendElevated,
      onMessage: (handler) => {
        setHandler(handler);
        return () => setHandler(() => {});
      },
    },
    pointerCoversScreen: options.pointerCoversScreen,
    fallback: options.redeliver,
    onScreen: options.onScreen,
    onServiceLock: options.onServiceLock,
  });
  return {
    setProtected: (value) => controller.setProtected(value),
    setLocked: (value) => controller.setLocked(value),
    take: (event, madeOn) => controller.send(event, madeOn),
    probe: () => controller.probe(),
    requestAccess: () => controller.requestAccess(),
    secureAttention: () => controller.secureAttention(),
    status: () => controller.status(),
    onChange: (listener) => controller.onChange(listener),
    confirmEnrollment: () => controller.confirmEnrollment(),
    cancelEnrollment: () => controller.cancelEnrollment(),
    dispose: () => controller.stop(),
  };
}
