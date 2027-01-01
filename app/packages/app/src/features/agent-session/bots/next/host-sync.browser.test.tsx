// The new layout keeps the Bots list in step between computers with the same module Amble's own uses, and exactly one mount runs it.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { createDotsRepository } from "../repository";
import { emptyHostDocument } from "../host-sync/document";
import { useHostLinks } from "../host-sync/links";
import { BotsHostSyncOwner, hostSyncClaimCount } from "../host-sync/owner";
// oxlint-disable-next-line import/default -- a ?raw import is the file\'s text
import entrySource from "./entry.tsx?raw";
// oxlint-disable-next-line import/default -- a ?raw import is the file\'s text
import mountSource from "./host-sync-mount.tsx?raw";
// oxlint-disable-next-line import/default -- a ?raw import is the file\'s text
import screenSource from "../screen.tsx?raw";

const fixture = vi.hoisted(() => ({
  hosts: [] as Array<{ serverId: string; label: string }>,
  runtimes: {} as Record<string, { client: unknown; connectionEpoch: number; online: boolean }>,
  sessions: {} as Record<string, { client: unknown; serverInfo: unknown }>,
  repository: null as unknown,
}));

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => fixture.hosts,
  useHostRuntimeSnapshot: (id: string) => fixture.runtimes[id] ?? null,
  getHostRuntimeStore: () => ({
    getHosts: () => fixture.hosts,
    getSnapshot: (id: string) => fixture.runtimes[id] ?? null,
  }),
  isHostRuntimeConnected: (snapshot: { online: boolean } | null) => snapshot?.online === true,
}));
vi.mock("@/stores/session-store", () => {
  const useSessionStore = Object.assign(
    (selector: (state: { sessions: typeof fixture.sessions }) => unknown) =>
      selector({ sessions: fixture.sessions }),
    { getState: () => ({ sessions: fixture.sessions }) },
  );
  return { useSessionStore };
});
vi.mock("../device-store", () => ({
  dotsRepository: new Proxy(
    {},
    { get: (_target, key) => (fixture.repository as Record<string | symbol, unknown>)[key] },
  ),
}));

const memory = () => {
  const values = new Map<string, string>();
  return {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => void values.set(key, value),
    removeItem: async (key: string) => void values.delete(key),
  };
};

function computer(id: string) {
  const bots = vi.fn(async () => ({
    type: "document" as const,
    generation: 0,
    document: emptyHostDocument(),
  }));
  const client = { bots };
  fixture.hosts.push({ serverId: id, label: `Computer ${id}` });
  fixture.runtimes[id] = { client, connectionEpoch: 1, online: true };
  fixture.sessions[id] = {
    client,
    serverInfo: { permissions: ["daemon.manage"], features: { botSync: true } },
  };
  return bots;
}

const mounts: Root[] = [];
function mount(element: Parameters<Root["render"]>[0]) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(element));
  mounts.push(root);
  return root;
}
const settle = () =>
  act(async () => void (await new Promise((resolve) => setTimeout(resolve, 50))));
const kinds = () =>
  Object.fromEntries(Object.entries(useHostLinks.getState().links).map(([id, l]) => [id, l.kind]));

afterEach(() => {
  for (const root of mounts.splice(0)) act(() => root.unmount());
  fixture.hosts.length = 0;
  for (const key of Object.keys(fixture.runtimes)) delete fixture.runtimes[key];
  for (const key of Object.keys(fixture.sessions)) delete fixture.sessions[key];
});

test("the new layout's sync mount links a computer and reads its Bots", async () => {
  fixture.repository = createDotsRepository(memory());
  const { NextBotsHostSync } = await import("./host-sync-mount");
  const host = computer("one");
  mount(createElement(NextBotsHostSync));
  await settle();
  expect(kinds()).toEqual({ one: "linked" });
  expect(host).toHaveBeenCalledWith({ action: "get" });
});

const press = (testID: string) =>
  act(async () => document.querySelector<HTMLElement>(`[data-testid="${testID}"]`)?.click());

test("a computer that does not answer gets a sidebar notice with Try again and Details", async () => {
  fixture.repository = createDotsRepository(memory());
  const { NextBotsHostSync, nextBotsHostNotice } = await import("./host-sync-mount");
  const host = computer("one");
  host.mockRejectedValue(new Error("No response to bot.bots.request after 30000ms"));
  mount(createElement("div", null, createElement(NextBotsHostSync), nextBotsHostNotice));
  await settle();
  const notice = () => document.querySelector('[data-testid="bot-host-notice"]')?.textContent ?? "";
  expect(notice()).toContain("Computer one");
  expect(notice()).not.toContain("bot.bots.request");
  await press("bot-host-notice-action-1");
  expect(notice()).toContain("No response to bot.bots.request after 30000ms");
  const asked = host.mock.calls.length;
  await press("bot-host-notice-action-0");
  await settle();
  expect(host.mock.calls.length).toBeGreaterThan(asked);
});

test("two layouts present at once run one sync, and the other takes over when it leaves", async () => {
  const repository = createDotsRepository(memory());
  const host = computer("one");
  const first = mount(createElement(BotsHostSyncOwner, { repository }));
  mount(createElement(BotsHostSyncOwner, { repository }));
  await settle();
  expect(hostSyncClaimCount()).toBe(2);
  expect(
    host.mock.calls.filter(
      (args) =>
        (args as unknown[])[0] && ((args as unknown[])[0] as { action: string }).action === "get",
    ),
  ).toHaveLength(1);
  expect(kinds()).toEqual({ one: "linked" });
  act(() => first.unmount());
  await settle();
  expect(hostSyncClaimCount()).toBe(1);
  expect(kinds()).toEqual({ one: "linked" });
  expect(useHostLinks.getState().links.one).toBeDefined();
});

test("the Bots layout mounts the guarded owner, and nothing mounts the bare runner", () => {
  expect(entrySource).toContain("<NextBotsHostSync />");
  expect(entrySource).toContain("hostNotice={nextBotsHostNotice}");
  expect(mountSource).toContain("<BotsHostSyncOwner");
  for (const source of [screenSource, entrySource, mountSource])
    expect(source).not.toContain("<BotsHostLinks");
});
