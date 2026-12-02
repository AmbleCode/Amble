import { createSocket } from "node:dgram";
import { describe, expect, it, vi } from "vitest";
import {
  WAKE_PACKET_REPETITIONS,
  WAKE_TARGET_ERROR,
  buildWakePacket,
  isAllowedWakeBroadcast,
  isValidWakeMac,
  sendWakePacket,
} from "./wake-sender.js";

vi.mock("node:dgram", () => ({ createSocket: vi.fn() }));

describe("desktop wake sender", () => {
  it("accepts unicast MACs and refuses zero, multicast and malformed ones", () => {
    expect(isValidWakeMac("AA:BB:CC:DD:EE:01")).toBe(true);
    expect(isValidWakeMac("00:00:00:00:00:00")).toBe(false);
    expect(isValidWakeMac("01:00:00:00:00:00")).toBe(false);
    expect(isValidWakeMac("AA:BB:CC:DD:EE")).toBe(false);
    expect(isValidWakeMac("nope")).toBe(false);
  });

  it("accepts private, link-local and global broadcasts only", () => {
    expect(isAllowedWakeBroadcast("192.168.1.255")).toBe(true);
    expect(isAllowedWakeBroadcast("10.0.0.255")).toBe(true);
    expect(isAllowedWakeBroadcast("172.16.5.255")).toBe(true);
    expect(isAllowedWakeBroadcast("169.254.255.255")).toBe(true);
    expect(isAllowedWakeBroadcast("255.255.255.255")).toBe(true);
    expect(isAllowedWakeBroadcast("8.8.8.8")).toBe(false);
    expect(isAllowedWakeBroadcast("not-an-ip")).toBe(false);
  });

  it("builds the 102-byte magic packet", () => {
    const packet = buildWakePacket("AA:BB:CC:DD:EE:01");
    expect(packet).toHaveLength(102);
    expect([...packet.subarray(0, 6)]).toEqual([255, 255, 255, 255, 255, 255]);
    expect([...packet.subarray(6, 12)]).toEqual([0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0x01]);
    expect([...packet.subarray(96, 102)]).toEqual([0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0x01]);
  });

  it("refuses an invalid target before opening a socket", async () => {
    await expect(
      sendWakePacket({ mac: "00:00:00:00:00:00", broadcast: "192.168.1.255" }),
    ).rejects.toThrow(WAKE_TARGET_ERROR);
    await expect(
      sendWakePacket({ mac: "AA:BB:CC:DD:EE:01", broadcast: "8.8.8.8" }),
    ).rejects.toThrow(WAKE_TARGET_ERROR);
  });

  it("broadcasts three identical magic packets and closes the socket", async () => {
    const send = vi.fn(
      (
        _packet: Uint8Array,
        _offset: number,
        _length: number,
        _port: number,
        _broadcast: string,
        done: (error: Error | null) => void,
      ) => done(null),
    );
    const close = vi.fn();
    vi.mocked(createSocket).mockReturnValue({
      once: vi.fn(),
      bind: (ready: () => void) => ready(),
      setBroadcast: vi.fn(),
      send,
      close,
    } as unknown as ReturnType<typeof createSocket>);

    await sendWakePacket({ mac: "AA:BB:CC:DD:EE:01", broadcast: "10.0.0.255" });

    expect(send).toHaveBeenCalledTimes(WAKE_PACKET_REPETITIONS);
    for (const call of send.mock.calls) {
      expect(call[0]).toEqual(buildWakePacket("AA:BB:CC:DD:EE:01"));
      expect(call.slice(1, 5)).toEqual([0, 102, 9, "10.0.0.255"]);
    }
    expect(close).toHaveBeenCalledTimes(1);
  });
});
