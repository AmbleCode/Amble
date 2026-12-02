import { createSocket } from "node:dgram";

/**
 * Electron Main-process Wake-on-LAN sender.
 *
 * The Node main process owns the UDP socket and exposes this through the
 * `lyre:remote-owner:sendWake` IPC method; the renderer cannot open a datagram
 * socket. Validation is repeated here because IPC input is untrusted: only a
 * unicast MAC and a private/link-local broadcast (or the global broadcast) pass.
 */

/** Wake-on-LAN convention; other ports are ignored by firmware. */
export const WAKE_BROADCAST_PORT = 9;
export const WAKE_PACKET_REPETITIONS = 3;

export interface WakePacketTarget {
  readonly mac: string;
  readonly broadcast: string;
}

const MAC_PATTERN = /^(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/;
const ZERO_MAC_PATTERN = /^(?:00:){5}00$/i;
export const WAKE_TARGET_ERROR = "WAKE_TARGET_INVALID";

export function isValidWakeMac(value: string): boolean {
  if (!MAC_PATTERN.test(value) || ZERO_MAC_PATTERN.test(value)) return false;
  return (Number.parseInt(value.slice(0, 2), 16) & 1) === 0;
}

export function isAllowedWakeBroadcast(value: string): boolean {
  if (value === "255.255.255.255") return true;
  const parts = value.split(".");
  if (parts.length !== 4) return false;
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN));
  if (octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = octets;
  if (a === undefined || b === undefined) return false;
  return (
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

/** Six 0xFF bytes followed by the MAC repeated sixteen times. */
export function buildWakePacket(mac: string): Uint8Array {
  const bytes = mac.split(":").map((value) => Number.parseInt(value, 16));
  const packet = new Uint8Array(6 + 16 * 6);
  packet.fill(0xff, 0, 6);
  for (let index = 0; index < 16; index++) packet.set(bytes, 6 + index * 6);
  return packet;
}

export async function sendWakePacket(target: WakePacketTarget): Promise<void> {
  if (!isValidWakeMac(target.mac) || !isAllowedWakeBroadcast(target.broadcast)) {
    throw new Error(WAKE_TARGET_ERROR);
  }
  const packet = buildWakePacket(target.mac);
  await new Promise<void>((resolve, reject) => {
    const socket = createSocket("udp4");
    const fail = (error: unknown) => {
      try {
        socket.close();
      } catch {
        // already closed
      }
      reject(error instanceof Error ? error : new Error(String(error)));
    };
    socket.once("error", fail);
    socket.bind(() => {
      socket.setBroadcast(true);
      let remaining = WAKE_PACKET_REPETITIONS;
      const sendNext = () => {
        socket.send(packet, 0, packet.length, WAKE_BROADCAST_PORT, target.broadcast, (error) => {
          if (error) return fail(error);
          remaining -= 1;
          if (remaining > 0) return sendNext();
          socket.close();
          resolve();
        });
      };
      sendNext();
    });
  });
}
