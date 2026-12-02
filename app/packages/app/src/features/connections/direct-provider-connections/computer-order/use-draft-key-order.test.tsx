/** @vitest-environment jsdom */
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ProviderPoolInput } from "@getpaseo/protocol/credential-pool";
import { useDraftKeyOrder } from "./use-draft-key-order";

const host = vi.hoisted(() => ({
  keepsOrder: true,
  requests: [] as unknown[],
  order: ["c-a", "c-b"],
  client: null as unknown,
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => host.keepsOrder }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => host.client,
  useHostRuntimeIsConnected: () => true,
}));

function entry(id: string, priority: number) {
  return { id, provider: "openai", priority, connection: { id: `c-${id}` } };
}

beforeEach(() => {
  host.keepsOrder = true;
  host.requests = [];
  host.order = ["c-a", "c-b"];
  host.client = {
    providerPool: async (input: ProviderPoolInput) => {
      host.requests.push(input);
      if (input.operation === "move") host.order = ["c-b", "c-a"];
      return { entries: [entry("a", 0), entry("b", 1)], startOrder: host.order };
    },
  };
});
afterEach(cleanup);

interface Preferences {
  keyOrder?: string[];
}

function mount(saved: string[] | undefined, override: string[] | null = null) {
  let preferences: Preferences = { keyOrder: saved };
  const save = vi.fn(async (update: (current: Preferences) => Preferences) => {
    preferences = update(preferences);
  });
  const hook = renderHook(() =>
    useDraftKeyOrder<Preferences>({
      serverId: "host",
      supported: true,
      override,
      saved: preferences.keyOrder,
      save,
    }),
  );
  return { hook, save, preferences: () => preferences };
}

test("a new chat follows the computer's order", async () => {
  const { hook } = mount(undefined);
  await waitFor(() => expect(hook.result.current.keyOrder).toEqual(["c-a", "c-b"]));
  expect(hook.result.current.perChat).toBe(true);
});

test("an order edited in the draft wins", async () => {
  const { hook } = mount(undefined, ["c-b"]);
  await waitFor(() => expect(hook.result.current.perChat).toBe(true));
  expect(hook.result.current.keyOrder).toEqual(["c-b"]);
});

test("moves the order saved on this device to the computer, once", async () => {
  const { hook, save, preferences } = mount(["c-b", "other-computer", "c-a"]);
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(host.requests).toContainEqual({
    operation: "move",
    provider: "openai",
    id: "b",
    position: 0,
  });
  expect(preferences().keyOrder).toEqual(["other-computer"]);
  hook.rerender();
  await waitFor(() => expect(hook.result.current.keyOrder).toEqual(["c-b", "c-a"]));
  expect(save).toHaveBeenCalledTimes(1);
});

test("an older computer keeps the order saved on this device", () => {
  host.keepsOrder = false;
  const { hook } = mount(["c-b"]);
  expect(hook.result.current).toEqual({ keyOrder: ["c-b"], perChat: false });
  expect(host.requests).toEqual([]);
});
