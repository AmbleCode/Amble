import { describe, expect, test, vi } from "vitest";
import { createTrackpadPointer } from "./pointer-mode";

describe("client trackpad cursor", () => {
  test.each([undefined, 1])("sensitivity %s preserves the exact original cursor path", (scale) => {
    const move = vi.fn();
    const p = createTrackpadPointer(vi.fn(), move, vi.fn(), scale);
    p.begin({ pointerId: 1, clientX: 20, clientY: 20 });
    p.move({ pointerId: 1, clientX: 45, clientY: -5 }, 100, 100);
    expect(move).toHaveBeenLastCalledWith({
      kind: "pointer",
      x: 12288,
      y: 4096,
      space: "normalized",
    });
  });

  test.each([
    [0.5, 8242, 8172],
    [1, 8292, 8152],
    [1.5, 8342, 8132],
    [-100, 8242, 8172],
    [100, 8342, 8132],
    [NaN, 8292, 8152],
    [Infinity, 8292, 8152],
  ])("bounded sensitivity %s scales only relative cursor travel", (scale, x, y) => {
    const move = vi.fn();
    const p = createTrackpadPointer(vi.fn(), move, vi.fn(), scale);
    p.begin({ pointerId: 1, clientX: 0, clientY: 0 });
    p.move({ pointerId: 1, clientX: 100, clientY: -40 }, 16384, 16384);
    expect(move).toHaveBeenLastCalledWith({ kind: "pointer", x, y, space: "normalized" });
    p.move({ pointerId: 1, clientX: 1e9, clientY: -1e9 }, 100, 100);
    expect(move).toHaveBeenLastCalledWith({ kind: "pointer", x: 16384, y: 0, space: "normalized" });
  });

  test("live sensitivity keeps the active contact, drag and release barrier without jumping", () => {
    const send = vi.fn(),
      move = vi.fn(),
      cancel = vi.fn();
    const p = createTrackpadPointer(send, move, cancel);
    const contact = { pointerId: 1, clientX: 0, clientY: 0 };
    p.begin(contact);
    p.setDragging(true);
    p.move({ ...contact, clientX: 20 }, 16384, 16384);
    send.mockClear();
    move.mockClear();
    p.setSensitivity(0.5);
    expect(send).not.toHaveBeenCalled();
    expect(move).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
    p.move({ ...contact, clientX: 40 }, 16384, 16384);
    expect(move).toHaveBeenLastCalledWith({
      kind: "pointer",
      x: 8222,
      y: 8192,
      space: "normalized",
    });
    p.release();
    p.end({ ...contact, clientX: 40 });
    p.move({ ...contact, clientX: 60 }, 16384, 16384);
    expect(move).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledExactlyOnceWith({
      kind: "pointer",
      x: 8222,
      y: 8192,
      space: "normalized",
      down: false,
      button: "left",
    });
  });

  test.each([0.5, 1.5])("sensitivity %s preserves the physical tap threshold", (scale) => {
    const send = vi.fn();
    const p = createTrackpadPointer(send, vi.fn(), vi.fn(), scale);
    const contact = { pointerId: 1, clientX: 0, clientY: 0 };
    p.begin(contact);
    p.move({ ...contact, clientX: 11 }, 16384, 16384);
    p.end({ ...contact, clientX: 11 });
    expect(send).not.toHaveBeenCalled();
    p.begin(contact);
    p.move({ ...contact, clientX: 10 }, 16384, 16384);
    p.end({ ...contact, clientX: 10 });
    expect(send.mock.calls.map(([event]) => event.down)).toEqual([true, false]);
  });

  test("moves relatively within normalized selected-screen bounds and never clicks a canceled contact", () => {
    const send = vi.fn(),
      move = vi.fn(),
      cancel = vi.fn();
    const p = createTrackpadPointer(send, move, cancel);
    p.begin({ pointerId: 1, clientX: 30, clientY: 30 });
    p.move({ pointerId: 1, clientX: 1000, clientY: -1000 }, 100, 100);
    expect(move).toHaveBeenLastCalledWith({ kind: "pointer", x: 16384, y: 0, space: "normalized" });
    p.end({ pointerId: 1, clientX: 1000, clientY: -1000 }, true);
    expect(send).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalled();
  });
  test("balanced tap, explicit drag cleanup and right-click own only their pointer state", () => {
    const send = vi.fn();
    const p = createTrackpadPointer(send, vi.fn(), vi.fn());
    const contact = { pointerId: 1, clientX: 30, clientY: 30 };
    p.begin(contact);
    p.end(contact);
    expect(send.mock.calls.map(([event]) => event.down)).toEqual([true, false]);
    send.mockClear();
    p.begin(contact);
    p.setDragging(true);
    p.release();
    p.end(contact);
    expect(send.mock.calls.map(([event]) => event.down)).toEqual([true, false]);
    send.mockClear();
    p.rightClick();
    expect(send.mock.calls.map(([event]) => [event.button, event.down])).toEqual([
      ["right", true],
      ["right", false],
    ]);
  });
  test("foreign contacts and invalid coordinates cannot move or complete a tap", () => {
    const send = vi.fn(),
      move = vi.fn();
    const p = createTrackpadPointer(send, move, vi.fn());
    p.begin({ pointerId: 1, clientX: 30, clientY: 30 });
    p.move({ pointerId: 2, clientX: 50, clientY: 50 }, 100, 100);
    p.move({ pointerId: 1, clientX: NaN, clientY: 50 }, 100, 100);
    p.end({ pointerId: 2, clientX: 50, clientY: 50 });
    expect(move).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});
