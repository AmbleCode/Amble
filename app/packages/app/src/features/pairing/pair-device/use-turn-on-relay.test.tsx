/** @vitest-environment jsdom */
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useSessionStore } from "@/stores/session-store";

const fixture = vi.hoisted(() => ({
  enabled: false,
  needsPaidPlan: false,
  patchDaemonConfig: vi.fn(async () => undefined),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => ({
    getDaemonConfig: async () => ({ config: { relay: { enabled: fixture.enabled } } }),
    patchDaemonConfig: fixture.patchDaemonConfig,
  }),
}));
vi.mock("@/features/account-billing/onboarding-plan-gate", () => ({
  useRelayNeedsPaidPlan: () => fixture.needsPaidPlan,
}));
import { useTurnOnRelay } from "./use-turn-on-relay";

function start() {
  useSessionStore.getState().initializeSession("host", null);
  useSessionStore.getState().updateSessionServerInfo("host", {
    serverId: "host",
    features: { relayConfig: true },
  } as never);
  return renderHook(() => useTurnOnRelay("host")).result.current;
}

afterEach(() => {
  cleanup();
  useSessionStore.getState().clearSession("host");
  fixture.enabled = false;
  fixture.needsPaidPlan = false;
  fixture.patchDaemonConfig.mockClear();
});

it("turns Relay on only when a link is asked for", async () => {
  const turnOnRelay = start();
  expect(fixture.patchDaemonConfig).not.toHaveBeenCalled();
  await turnOnRelay();
  expect(fixture.patchDaemonConfig).toHaveBeenCalledExactlyOnceWith({ relay: { enabled: true } });
});

it.each([
  ["Relay is already on", { enabled: true }],
  ["the computer is on Free", { needsPaidPlan: true }],
])("leaves the setting alone when %s", async (_name, state) => {
  Object.assign(fixture, state);
  await start()();
  expect(fixture.patchDaemonConfig).not.toHaveBeenCalled();
});
