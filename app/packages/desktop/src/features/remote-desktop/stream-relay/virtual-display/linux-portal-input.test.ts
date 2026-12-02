import { PassThrough } from "node:stream";
import { describe, expect, test, vi } from "vitest";
import { createPortalInputSink, encodePortalInput } from "./linux-portal-input.js";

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
