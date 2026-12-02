/** @vitest-environment jsdom */
import { expect, test, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const fixture = vi.hoisted(() => ({ localServerId: null as string | null }));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerId: () => fixture.localServerId,
}));

import { usePairDeviceAccessAvailable } from "./availability";

test("a client device without a local host daemon has no device management", () => {
  fixture.localServerId = null;
  expect(renderHook(() => usePairDeviceAccessAvailable()).result.current).toBe(false);
});

test("the install that runs the host daemon has device management", () => {
  fixture.localServerId = "srv_local";
  expect(renderHook(() => usePairDeviceAccessAvailable()).result.current).toBe(true);
});
