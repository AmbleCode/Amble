import { ipcMain } from "electron";
import type {
  ElevatedDeviceKeyStore,
  ElevatedServicePins,
} from "@amble/protocol/desktop-elevated-device";

/**
 * The desktop viewer's elevated-input key, offered to the Amble window that
 * asks, without the private key ever crossing. What crosses is the public key,
 * single-use ephemeral public points, an ECDH secret for an ephemeral key this
 * same window was issued, and a signature over exactly one shape: the device
 * session transcript, naming this device's key and an ephemeral this window was
 * issued. It cannot sign anything else, so a compromised page cannot use the
 * key as a general signing oracle. Whatever it signs only proves this device to
 * the service; the service's grant list is still the authority.
 */

export const ELEVATED_VIEWER_COMMANDS = {
  publicKey: "amble:elevated-viewer:public-key",
  ephemeral: "amble:elevated-viewer:ephemeral",
  sign: "amble:elevated-viewer:sign",
  ecdh: "amble:elevated-viewer:ecdh",
  pinGet: "amble:elevated-viewer:pin-get",
  pinSet: "amble:elevated-viewer:pin-set",
} as const;

const POINT = 65;
const CHALLENGE = 32;
const DEVICE_PREFIX = new TextEncoder().encode("amble-elevated-input-v1\0device\0");
const TRANSCRIPT_LENGTH = DEVICE_PREFIX.length + 4 * POINT + CHALLENGE;
const MAX_ISSUED_PER_WINDOW = 4;
const MAX_COMPUTER_ID = 200;

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const isPoint = (value: unknown): value is Uint8Array =>
  value instanceof Uint8Array && value.length === POINT && value[0] === 4;

export interface RegisterElevatedViewerIpcOptions {
  isTrustedRequest(event: Electron.IpcMainInvokeEvent): boolean;
  keys: ElevatedDeviceKeyStore;
  pins: ElevatedServicePins;
}

export function registerElevatedViewerIpc(options: RegisterElevatedViewerIpcOptions): () => void {
  /** Ephemeral public points issued to each window, by sender id. */
  const issued = new Map<number, string[]>();

  const trusted = (event: Electron.IpcMainInvokeEvent) => {
    if (!options.isTrustedRequest(event)) throw new Error("ELEVATED_VIEWER_UNTRUSTED_SENDER");
    return event.sender.id;
  };
  const forget = (windowId: number, ephemeral: Uint8Array) => {
    const list = issued.get(windowId) ?? [];
    issued.set(
      windowId,
      list.filter((entry) => entry !== hex(ephemeral)),
    );
  };
  const owns = (windowId: number, ephemeral: Uint8Array) =>
    (issued.get(windowId) ?? []).includes(hex(ephemeral));
  const watch = (event: Electron.IpcMainInvokeEvent, windowId: number) => {
    if (issued.has(windowId)) return;
    issued.set(windowId, []);
    event.sender.once?.("destroyed", () => issued.delete(windowId));
  };

  ipcMain.handle(ELEVATED_VIEWER_COMMANDS.publicKey, async (event) => {
    trusted(event);
    return await options.keys.getPublicKey();
  });

  ipcMain.handle(ELEVATED_VIEWER_COMMANDS.ephemeral, async (event) => {
    const windowId = trusted(event);
    watch(event, windowId);
    const point = await options.keys.newEphemeral();
    const list = [...(issued.get(windowId) ?? []), hex(point)];
    // The key store keeps only a few; mirror that so an old one cannot be named later.
    issued.set(windowId, list.slice(-MAX_ISSUED_PER_WINDOW));
    return point;
  });

  ipcMain.handle(ELEVATED_VIEWER_COMMANDS.sign, async (event, transcript: unknown) => {
    const windowId = trusted(event);
    if (!(transcript instanceof Uint8Array) || transcript.length !== TRANSCRIPT_LENGTH)
      throw new Error("ELEVATED_VIEWER_BAD_TRANSCRIPT");
    if (!DEVICE_PREFIX.every((byte, index) => transcript[index] === byte))
      throw new Error("ELEVATED_VIEWER_BAD_TRANSCRIPT");
    const at = DEVICE_PREFIX.length;
    const deviceKey = transcript.slice(at, at + POINT);
    const serviceKey = transcript.slice(at + POINT, at + 2 * POINT);
    const deviceEphemeral = transcript.slice(at + 2 * POINT, at + 3 * POINT);
    const serviceEphemeral = transcript.slice(at + 3 * POINT, at + 4 * POINT);
    if (!isPoint(deviceKey) || !isPoint(serviceKey) || !isPoint(serviceEphemeral))
      throw new Error("ELEVATED_VIEWER_BAD_TRANSCRIPT");
    if (hex(deviceKey) !== hex(await options.keys.getPublicKey()))
      throw new Error("ELEVATED_VIEWER_NOT_THIS_DEVICE");
    if (!isPoint(deviceEphemeral) || !owns(windowId, deviceEphemeral))
      throw new Error("ELEVATED_VIEWER_UNKNOWN_EPHEMERAL");
    return await options.keys.signTranscript(transcript);
  });

  ipcMain.handle(ELEVATED_VIEWER_COMMANDS.ecdh, async (event, own: unknown, peer: unknown) => {
    const windowId = trusted(event);
    if (!isPoint(own) || !isPoint(peer)) throw new Error("ELEVATED_VIEWER_BAD_KEY");
    if (!owns(windowId, own)) throw new Error("ELEVATED_VIEWER_UNKNOWN_EPHEMERAL");
    // Single use, as the key store itself enforces.
    forget(windowId, own);
    return await options.keys.ecdh(own, peer);
  });

  ipcMain.handle(ELEVATED_VIEWER_COMMANDS.pinGet, async (event, computerId: unknown) => {
    trusted(event);
    if (
      typeof computerId !== "string" ||
      computerId.length < 1 ||
      computerId.length > MAX_COMPUTER_ID
    )
      throw new Error("ELEVATED_VIEWER_BAD_COMPUTER");
    return await options.pins.get(computerId);
  });

  ipcMain.handle(
    ELEVATED_VIEWER_COMMANDS.pinSet,
    async (event, computerId: unknown, serviceKey: unknown) => {
      trusted(event);
      if (
        typeof computerId !== "string" ||
        computerId.length < 1 ||
        computerId.length > MAX_COMPUTER_ID ||
        !isPoint(serviceKey)
      )
        throw new Error("ELEVATED_VIEWER_BAD_PIN");
      await options.pins.set(computerId, serviceKey);
    },
  );

  return () => {
    for (const channel of Object.values(ELEVATED_VIEWER_COMMANDS)) ipcMain.removeHandler(channel);
    issued.clear();
  };
}
