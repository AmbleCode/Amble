/** @vitest-environment jsdom */
import React from "react";
import { render, cleanup } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { useMountedRef } from "./use-mounted-ref";

afterEach(cleanup);

test("stays mounted-true across a StrictMode setup→cleanup→setup cycle", () => {
  let seen: React.RefObject<boolean> | null = null;
  function Probe() {
    seen = useMountedRef();
    return null;
  }
  const view = render(
    <React.StrictMode>
      <Probe />
    </React.StrictMode>,
  );
  expect(seen).not.toBeNull();
  expect((seen as unknown as React.RefObject<boolean>).current).toBe(true);

  // A real remount (unmount then mount again) also ends mounted-true.
  view.unmount();
  const second = render(
    <React.StrictMode>
      <Probe />
    </React.StrictMode>,
  );
  expect((seen as unknown as React.RefObject<boolean>).current).toBe(true);
  second.unmount();
});
