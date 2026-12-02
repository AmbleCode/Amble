import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { createDotsRepository } from "../repository";
import { emptyHostDocument } from "./document";
import { useHostLinks } from "./links";
import { BotsHostLinks } from "./runner";

interface Info {
  permissions?: string[];
  features?: { songBotSync?: boolean };
}
const fixture = vi.hoisted(() => ({
  hosts: [] as Array<{ serverId: string }>,
  runtimes: {} as Record<string, { client: unknown; connectionEpoch: number; online: boolean }>,
  sessions: {} as Record<string, { client: unknown; serverInfo: Info }>,
}));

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

const memory = () => {
  const values = new Map<string, string>();
  return {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => void values.set(key, value),
    removeItem: async (key: string) => void values.delete(key),
  };
};

function computer(
  id: string,
  options: { online?: boolean; permissions?: string[]; sync?: boolean; noMethod?: boolean },
) {
  const botsBots = vi.fn(async () => ({
    type: "document" as const,
    generation: 0,
    document: emptyHostDocument(),
  }));
  const client = options.noMethod ? {} : { songBots: botsBots };
  fixture.hosts.push({ serverId: id });
  fixture.runtimes[id] = { client, connectionEpoch: 1, online: options.online ?? true };
  fixture.sessions[id] = {
    client,
    serverInfo: {
      permissions: options.permissions ?? ["daemon.manage"],
      features: { songBotSync: options.sync ?? true },
    },
  };
  return botsBots;
}

const mounts: Root[] = [];
function mount(repository = createDotsRepository(memory())) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(createElement(BotsHostLinks, { repository })));
  mounts.push(root);
  return { root, repository };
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

test("links every connected owner computer that offers Bots sync, with no choosing", async () => {
  const one = computer("one", {});
  const two = computer("two", {});
  mount();
  await settle();
  expect(kinds()).toEqual({ one: "linked", two: "linked" });
  expect(one).toHaveBeenCalledWith({ action: "get" });
  expect(two).toHaveBeenCalledWith({ action: "get" });
});

test("explains why a computer is not linked and never syncs with it", async () => {
  const offline = computer("offline", { online: false });
  const viewer = computer("viewer", { permissions: ["workspace.read"] });
  const old = computer("old", { sync: false });
  computer("bare", { noMethod: true });
  const waiting = computer("waiting", {});
  fixture.sessions.waiting.serverInfo.permissions = undefined;
  mount();
  await settle();
  expect(kinds()).toEqual({
    offline: "offline",
    viewer: "viewer",
    old: "unsupported",
    bare: "unsupported",
    waiting: "checking",
  });
  for (const calls of [offline, viewer, old, waiting]) expect(calls).not.toHaveBeenCalled();
});

test("stops syncing and forgets a computer that is no longer connected", async () => {
  computer("gone", {});
  const { root, repository } = mount();
  await settle();
  expect(kinds()).toEqual({ gone: "linked" });
  fixture.hosts.length = 0;
  act(() => root.render(createElement(BotsHostLinks, { repository })));
  await settle();
  expect(kinds()).toEqual({});
});

const bot = { id: "old", name: "Old", instructions: "", spaceId: null };
const withBot = (data: { dots: unknown[] }) => ({ ...data, dots: [bot] }) as never;

test("uploads Bots that were on the device before linking, without a review step", async () => {
  const host = computer("one", {});
  const repository = createDotsRepository(memory());
  await repository.load();
  repository.change(withBot);
  mount(repository);
  await settle();
  await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 300))));
  expect(host).toHaveBeenCalledWith(
    expect.objectContaining({
      action: "save",
      document: expect.objectContaining({ bots: [expect.objectContaining({ id: "old" })] }),
    }),
  );
});

test("uploads a Bot created after linking", async () => {
  const host = computer("one", {});
  const repository = createDotsRepository(memory());
  await repository.load();
  mount(repository);
  await settle();
  repository.change(withBot);
  await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 900))));
  expect(host).toHaveBeenCalledWith(expect.objectContaining({ action: "save" }));
});
