/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const A = "computer-a";
const B = "computer-b";
const fixture = vi.hoisted(() => {
  const clients = new Map<
    string,
    { songBots(request: { action: string; look?: string }): Promise<unknown> }
  >();
  const state = {
    hosts: ["computer-a"] as string[],
    connected: true,
    owner: true,
    feature: true,
    epoch: 1,
    reply: {} as Record<string, (request: { action: string; look?: string }) => Promise<unknown>>,
    clientFor(serverId: string) {
      let client = clients.get(serverId);
      if (!client) {
        client = {
          songBots: (request) =>
            (state.reply[serverId] ?? (async () => ({ type: "look", look: null })))(request),
        };
        clients.set(serverId, client);
      }
      return client;
    },
  };
  return state;
});

vi.mock("@/storage/legacy-key-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
  },
}));
vi.mock("@/runtime/host-runtime", () => {
  const snapshot = (serverId: string) => ({
    serverId,
    client: fixture.clientFor(serverId),
    connectionEpoch: fixture.epoch,
    connectionStatus: fixture.connected ? "online" : "offline",
  });
  return {
    useHosts: () => fixture.hosts.map((serverId) => ({ serverId })),
    useHostRuntimeSnapshot: (serverId: string) => snapshot(serverId),
    isHostRuntimeConnected: (value: { connectionStatus?: string } | null) =>
      value?.connectionStatus === "online",
    getHostRuntimeStore: () => ({ getSnapshot: (serverId: string) => snapshot(serverId) }),
  };
});
vi.mock("@/stores/session-store", () => {
  const state = () => ({
    sessions: Object.fromEntries(
      fixture.hosts.map((serverId) => [
        serverId,
        {
          client: fixture.clientFor(serverId),
          serverInfo: {
            permissions: fixture.owner ? ["daemon.manage"] : [],
            features: fixture.feature ? { songBotLook: true } : {},
          },
        },
      ]),
    ),
  });
  const useSessionStore = (selector: (value: ReturnType<typeof state>) => unknown) =>
    selector(state());
  useSessionStore.getState = state;
  return { useSessionStore };
});

import { useBotLook } from "../look/bot-look-context";
import { HostBotLookProvider } from "./look-watch";
import { chooseBotLook, useBotLookStore } from "./look-store";

function Probe() {
  const look = useBotLook();
  return <span data-testid="out">{JSON.stringify(look)}</span>;
}
const read = (view: ReturnType<typeof render>) =>
  JSON.parse(view.getByTestId("out").textContent ?? "{}");
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const empty = () => ({
  deviceLook: null,
  byHost: {},
  pendingByHost: {},
  seededByHost: {},
  lastHost: null,
});

beforeEach(() => {
  fixture.hosts = [A];
  fixture.connected = true;
  fixture.owner = true;
  fixture.feature = true;
  fixture.epoch += 1;
  fixture.reply = {};
  useBotLookStore.setState(empty());
});
afterEach(cleanup);

test("the first frame uses the computer's cached look, before any request", () => {
  useBotLookStore.setState({ ...empty(), byHost: { [A]: "future-look" } });
  const view = render(
    <HostBotLookProvider host={A} active>
      <Probe />
    </HostBotLookProvider>,
  );
  // Unknown id: drawn as the default, exposed as saved.
  expect(read(view)).toEqual({ id: "pet", raw: "future-look", drawn: false });
});

test("a computer with no look is seeded once from the device choice", async () => {
  useBotLookStore.setState({ ...empty(), deviceLook: "orb" });
  const sent: unknown[] = [];
  fixture.reply[A] = async (request) => {
    sent.push(request);
    return request.action === "set_look"
      ? { type: "look", look: request.look }
      : { type: "look", look: null };
  };
  const view = render(
    <HostBotLookProvider host={A} active>
      <Probe />
    </HostBotLookProvider>,
  );
  await vi.waitFor(() => expect(useBotLookStore.getState().byHost[A]).toBe("orb"));
  expect(sent[0]).toEqual({ action: "look" });
  expect(sent[1]).toEqual({ action: "set_look", look: "orb" });
  expect(
    sent.filter((request) => (request as { action: string }).action === "set_look"),
  ).toHaveLength(1);
  expect(read(view)).toEqual({ id: "orb", raw: "orb", drawn: true });
  expect(useBotLookStore.getState().seededByHost[A]).toBe(true);
});

test("an unavailable computer keeps the cache and pending choice, and shows no error", async () => {
  useBotLookStore.setState({ ...empty(), byHost: { [A]: "orb" } });
  fixture.reply[A] = async () => {
    throw new Error("BOT_LOOK_UNAVAILABLE");
  };
  const view = render(
    <HostBotLookProvider host={A} active>
      <Probe />
    </HostBotLookProvider>,
  );
  await flush();
  act(() => chooseBotLook("pet", A));
  await flush();
  expect(read(view)).toEqual({ id: "pet", raw: "pet", drawn: true });
  expect(useBotLookStore.getState().pendingByHost[A]).toBe("pet");
  expect(view.container.textContent).not.toContain("BOT_LOOK");
});

test("each computer keeps its own look, and the open one is shown", async () => {
  fixture.hosts = [A, B];
  fixture.reply[A] = async () => ({ type: "look", look: "orb" });
  fixture.reply[B] = async () => ({ type: "look", look: "pet" });
  const view = render(
    <HostBotLookProvider host={B} active>
      <Probe />
    </HostBotLookProvider>,
  );
  await vi.waitFor(() => expect(useBotLookStore.getState().byHost[A]).toBe("orb"));
  await vi.waitFor(() => expect(useBotLookStore.getState().byHost[B]).toBe("pet"));
  expect(read(view)).toEqual({ id: "pet", raw: "pet", drawn: true });
});

test("an older host feature keeps the device value and sends no look request", async () => {
  fixture.feature = false;
  useBotLookStore.setState({ ...empty(), deviceLook: "pet" });
  const sent: unknown[] = [];
  fixture.reply[A] = async (request) => {
    sent.push(request);
    return { type: "look", look: null };
  };
  const view = render(
    <HostBotLookProvider host={A} active>
      <Probe />
    </HostBotLookProvider>,
  );
  await flush();
  expect(sent).toEqual([]);
  expect(read(view)).toEqual({ id: "pet", raw: "pet", drawn: true });
});
