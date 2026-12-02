/** @vitest-environment jsdom */
import React, { StrictMode, useState } from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { useStatusRingRotation } from "./clock";
import { getStatusRingRotation } from "./geometry";

const motion = vi.hoisted(() => ({ reduced: false }));
// Vitest resolves .web first; exercise the native/base clock without changing app resolution.
vi.mock("./clock.web", () => vi.importActual("./clock.ts"));
vi.mock("react-native-worklets", () => ({
  scheduleOnUI: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));
vi.mock("react-native-reanimated", () => {
  function makeMutable<T>(initial: T) {
    let value = initial;
    const listeners = new Map<number, (next: T) => void>();
    return {
      get value() {
        return value;
      },
      set value(next: T) {
        value = next;
        for (const listener of listeners.values()) listener(next);
      },
      addListener: (id: number, listener: (next: T) => void) => listeners.set(id, listener),
      removeListener: (id: number) => listeners.delete(id),
    };
  }
  return {
    makeMutable,
    useSharedValue: <T,>(value: T) => useState(() => makeMutable(value))[0],
    useReducedMotion: () => motion.reduced,
  };
});

let frames: FrameRequestCallback[] = [];
function frame(now: number) {
  vi.setSystemTime(now);
  const callbacks = frames;
  frames = [];
  act(() => callbacks.forEach((callback) => callback(now)));
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  motion.reduced = false;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
});
afterEach(() => {
  cleanup();
  frame(1000); // Let the shared loop observe its last consumer leaving.
  expect(frames).toHaveLength(0);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("native status ring clock", () => {
  it("freezes a hidden ring while visible siblings advance, then rejoins their phase", () => {
    let active = true;
    const ring = renderHook(() => useStatusRingRotation(), {
      wrapper: ({ children }) => (
        <StrictMode>
          <RetainedPanelActivity active={active}>{children}</RetainedPanelActivity>
        </StrictMode>
      ),
    });
    const sibling = renderHook(() => useStatusRingRotation());
    expect(frames).toHaveLength(1);
    frame(100);
    expect(ring.result.current.value).toBe(getStatusRingRotation(100));
    active = false;
    ring.rerender();
    frame(200);
    expect(ring.result.current.value).toBe(getStatusRingRotation(100));
    expect(sibling.result.current.value).toBe(getStatusRingRotation(200));
    active = true;
    ring.rerender();
    expect(ring.result.current.value).toBe(sibling.result.current.value);
    expect(frames).toHaveLength(1);
    ring.unmount();
    sibling.unmount();
    frame(300);
    expect(frames).toHaveLength(0);
  });

  it("starts no loop for hidden or reduced-motion consumers", () => {
    renderHook(() => useStatusRingRotation(), {
      wrapper: ({ children }) => (
        <RetainedPanelActivity active={false}>{children}</RetainedPanelActivity>
      ),
    });
    motion.reduced = true;
    const reduced = renderHook(() => useStatusRingRotation());
    expect(reduced.result.current.value).toBe(0);
    expect(frames).toHaveLength(0);
  });
});
