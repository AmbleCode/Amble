// The new layout keeps the Bots list in step between computers with the same module the current
// layout uses, and exactly one mount runs it.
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
// oxlint-disable-next-line import/default -- a ?raw import is the file\'s text
import workspaceSource from "../workspace.tsx?raw";

const fixture = vi.hoisted(() => ({
  hosts: [] as Array<{ serverId: string }>,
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
  fixture.hosts.push({ serverId: id });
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
  expect(document.querySelector('[data-testid="bot-host-sync"]')).not.toBeNull();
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

test("both layouts mount the guarded owner, and nothing mounts the bare runner", () => {
  expect(entrySource).toContain("<NextBotsHostSync />");
  expect(mountSource).toContain("<BotsHostSyncOwner");
  expect(workspaceSource).toContain("<BotsHostSyncOwner");
  for (const source of [workspaceSource, screenSource, entrySource, mountSource])
    expect(source).not.toContain("<BotsHostLinks");
});
