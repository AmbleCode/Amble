/** @vitest-environment jsdom */
import React, { useCallback } from "react";
import type { View } from "react-native";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useStatusRingAnimationRef } from "./clock.web";

let reduced = false;
let preference: EventTarget;
const cancel = vi.fn();
const animate = vi.fn(() => ({ cancel, startTime: null as number | null }));
const originalAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "animate");

function Ring() {
  const ref = useStatusRingAnimationRef();
  const setRef = useCallback(
    (node: HTMLDivElement | null) => ref(node as unknown as View | null),
    [ref],
  );
  return <div ref={setRef} />;
}

beforeEach(() => {
  reduced = false;
  preference = new EventTarget();
  Object.defineProperty(preference, "matches", { get: () => reduced });
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => preference),
  );
  Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: animate });
});
afterEach(() => {
  cleanup();
  if (originalAnimate) Object.defineProperty(HTMLElement.prototype, "animate", originalAnimate);
  else Reflect.deleteProperty(HTMLElement.prototype, "animate");
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("keeps the running ring static for reduced motion", () => {
  reduced = true;
  render(<Ring />);
  expect(animate).not.toHaveBeenCalled();
});

it("responds to reduced-motion changes, rejoins the shared epoch and disposes", () => {
  const ring = render(<Ring />);
  expect(animate).toHaveBeenCalledTimes(1);
  expect(animate.mock.results[0].value.startTime).toBe(0);
  reduced = true;
  preference.dispatchEvent(new Event("change"));
  expect(cancel).toHaveBeenCalledTimes(1);
  reduced = false;
  preference.dispatchEvent(new Event("change"));
  expect(animate).toHaveBeenCalledTimes(2);
  expect(animate.mock.results[1].value.startTime).toBe(0);
  ring.unmount();
  expect(cancel).toHaveBeenCalledTimes(2);
  preference.dispatchEvent(new Event("change"));
  expect(animate).toHaveBeenCalledTimes(2);
});
