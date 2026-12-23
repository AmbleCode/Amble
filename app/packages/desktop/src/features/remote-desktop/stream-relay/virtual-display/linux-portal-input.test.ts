import { PassThrough } from "node:stream";
import { describe, expect, test, vi } from "vitest";
import { createPortalInputSink, encodePortalInput } from "./linux-portal-input.js";
import { linuxPhysicalKey } from "./linux-portal-keys.js";

describe("portal EIS input", () => {
  test("encodes only normalized exact-region pointer and allowlisted key commands", () => {
    expect(encodePortalInput({ kind: "pointer", x: 8192, y: 16384, space: "normalized" })).toEqual(
      Buffer.from([76, 69, 73, 49, 1, 0, 0, 0, 0, 32, 0, 64]),
    );
    expect(encodePortalInput({ kind: "pointer", x: 8192, y: 8192, space: "screen" })).toBeNull();
    expect(encodePortalInput({ kind: "key", key: "a" })?.readUInt16LE(6)).toBe(30);
    expect(encodePortalInput({ kind: "key", key: "UnrecognizedKey" })).toBeNull();
    expect(encodePortalInput({ kind: "text", text: "committed text" })).toBeNull();
    expect(encodePortalInput({ kind: "scroll", dx: -5, dy: 8 })?.readInt16LE(8)).toBe(-5);
  });

  test("a placed physical code selects the evdev key; an unplaced one falls back to the name", () => {
    const key = (event: { key: string; code?: string; down?: boolean }) =>
      encodePortalInput({ kind: "key", ...event })?.readUInt16LE(6);
    expect(key({ key: "a", code: "KeyA" })).toBe(30);
    // The layout-dependent name is ignored when the physical key is known.
    expect(key({ key: "q", code: "KeyA" })).toBe(30);
    expect(key({ key: "Shift", code: "ShiftRight" })).toBe(54);
    expect(key({ key: "Control", code: "ControlRight" })).toBe(97);
    expect(key({ key: "Enter", code: "NumpadEnter" })).toBe(96);
    expect(key({ key: "5", code: "Numpad5" })).toBe(76);
    expect(key({ key: "F13", code: "F13" })).toBe(183);
    expect(key({ key: "F24", code: "F24" })).toBe(194);
    expect(key({ key: "`", code: "IntlBackslash" })).toBe(86);
    expect(key({ key: "a", code: "NotARealCode" })).toBe(30);
    expect(key({ key: "Unknown", code: "NotARealCode" })).toBeUndefined();
    expect(encodePortalInput({ kind: "key", key: "a", code: "KeyA", down: false })?.[4]).toBe(5);
    expect(linuxPhysicalKey("toString")).toBeNull();
    expect(linuxPhysicalKey(undefined)).toBeNull();
  });

  test("every placed physical code maps to a distinct in-range evdev key", () => {
    const codes = [
      ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((letter) => `Key${letter}`),
      ...Array.from({ length: 10 }, (_, digit) => `Digit${digit}`),
      ...Array.from({ length: 24 }, (_, index) => `F${index + 1}`),
      ...Array.from({ length: 10 }, (_, digit) => `Numpad${digit}`),
    ];
    const seen = new Set<number>();
    for (const code of codes) {
      const value = linuxPhysicalKey(code);
      expect(value, code).not.toBeNull();
      expect(value as number).toBeGreaterThan(0);
      expect(value as number).toBeLessThan(0x2ff);
      seen.add(value as number);
    }
    expect(seen.size).toBe(codes.length);
  });

  test("a key-up without a code releases the key its key-down pressed", () => {
    const pipe = new PassThrough();
    const sink = createPortalInputSink({
      leaseId: "portal-1",
      pipe,
      isReady: () => true,
      scrollReady: false,
    });
    expect(sink.startSession?.("viewer-1", { portalLeaseId: "portal-1" })).toBe(true);
    sink.applyInput("viewer-1", { kind: "key", key: "Shift", code: "ShiftRight" });
    sink.applyInput("viewer-1", { kind: "key", key: "Shift", down: false });
    const bytes = pipe.read() as Buffer;
    expect(bytes.readUInt16LE(6)).toBe(54);
    expect(bytes.readUInt16LE(18)).toBe(54);
    expect(bytes[16]).toBe(5);
    // A later name-only press is not stuck to the earlier physical key.
    sink.applyInput("viewer-1", { kind: "key", key: "Shift" });
    expect((pipe.read() as Buffer).readUInt16LE(6)).toBe(42);
    sink.close?.();
    pipe.destroy();
  });

  test("only one exact lease-bound control session writes to the portal pipe", () => {
    const pipe = new PassThrough();
    let ready = false;
    const unavailable = vi.fn();
    const sink = createPortalInputSink({
      leaseId: "portal-1",
      pipe,
      isReady: () => ready,
      scrollReady: false,
    });
    const event = { kind: "pointer" as const, x: 1, y: 2, space: "normalized" as const };
    expect(sink.startSession?.("viewer-1", { portalLeaseId: "portal-1" })).toBe(false);
    ready = true;
    expect(sink.startSession?.("viewer-1", { portalLeaseId: "other" })).toBe(false);
    expect(
      sink.startSession?.("viewer-1", { portalLeaseId: "portal-1", onUnavailable: unavailable }),
    ).toBe(true);
    expect(sink.startSession?.("viewer-2", { portalLeaseId: "portal-1" })).toBe(false);
    expect(sink.applyInput("viewer-2", event)).toMatchObject({ status: "denied" });
    expect(sink.applyInput("viewer-1", event)).toMatchObject({ status: "accepted" });
    expect(sink.applyInput("viewer-1", { kind: "scroll", dx: 0, dy: 1 })).toMatchObject({
      status: "denied",
    });
    expect(pipe.read()).toHaveLength(12);
    sink.endSession?.("viewer-1");
    expect(sink.applyInput("viewer-1", event)).toMatchObject({ status: "denied" });
    sink.close?.();
    pipe.destroy();
    expect(unavailable).not.toHaveBeenCalled();
  });
});
