import { describe, expect, test, vi } from "vitest";
import type { DesktopElevatedViewerBridge } from "@/desktop/host";
import type { RemotePeer } from "../remote-app/signals";
import { createDesktopViewerElevated } from "./elevated-viewer";

const bridge = {} as DesktopElevatedViewerBridge;
const peer = (parts: Partial<RemotePeer> = {}) =>
  ({
    sendElevated: vi.fn(() => true),
    setElevatedHandler: vi.fn(),
    ...parts,
  }) as unknown as RemotePeer;
const base = { computerId: "c", pointerCoversScreen: () => true, redeliver: () => {} };

describe("desktop viewer elevated input", () => {
  test("is never created without the desktop key bridge (browser, phone)", () => {
    expect(
      createDesktopViewerElevated({ ...base, bridge: undefined, peer: peer(), directInput: true }),
    ).toBeNull();
  });

  test("is never created without the direct channel or a peer that carries it", () => {
    expect(
      createDesktopViewerElevated({ ...base, bridge, peer: peer(), directInput: false }),
    ).toBeNull();
    expect(
      createDesktopViewerElevated({
        ...base,
        bridge,
        peer: peer({ sendElevated: undefined }),
        directInput: true,
      }),
    ).toBeNull();
    expect(
      createDesktopViewerElevated({
        ...base,
        bridge,
        peer: peer({ setElevatedHandler: undefined }),
        directInput: true,
      }),
    ).toBeNull();
  });

  test("when created it sends nothing and takes nothing until a window is protected", () => {
    const p = peer();
    const elevated = createDesktopViewerElevated({ ...base, bridge, peer: p, directInput: true })!;
    expect(elevated).not.toBeNull();
    expect(elevated.take({ kind: "key", key: "a", down: true })).toBe(false);
    expect(p.sendElevated).not.toHaveBeenCalled();
    elevated.dispose();
  });
});
