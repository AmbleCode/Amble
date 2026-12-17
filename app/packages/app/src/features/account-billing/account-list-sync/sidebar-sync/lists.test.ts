import { isOwnComputer } from "./own-computers";
import { isSidebarListKey } from "@getpaseo/protocol/sidebar-sync";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SidebarSyncEntries } from "@getpaseo/protocol/sidebar-sync";
const f = vi.hoisted(() => ({
  detached: false,
  agents: new Map<string, { workspaceId: string }>(),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("@/workspace-tabs/window-mode", () => ({ isDetachedPanelWindow: () => f.detached }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: { getState: () => ({ sessions: { host: { agents: f.agents } } }) },
}));
vi.mock("@/workspace-tabs/model", () => ({
  buildWorkspaceTabPersistenceKey: (input: { serverId: string; workspaceId: string }) =>
    `${input.serverId}:${input.workspaceId}`,
}));
vi.mock("@/stores/workspace-layout-store", async () => {
  const { create } = await import("zustand");
  return {
    useWorkspaceLayoutStore: create(() => ({
      pinnedAgentIdsByWorkspace: {} as Record<string, Set<string>>,
    })),
  };
});
import { useSidebarOrderStore } from "@/stores/sidebar-order-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { mergeSidebarEntries, startSidebarSync, type SidebarSyncHost } from "./engine";
import {
  applyListPreferences,
  isLocalListGrowth,
  preferencesFromAccountLists,
  readListPreferences,
  subscribeListPreferences,
} from "./lists";

const k = (...parts: string[]) => JSON.stringify(parts);
const projects = k("order", "projects");
const entry = (value: string[] | true | null, clock = 1, sourceId = "other") => ({
  value,
  clock,
  sourceId,
});
beforeEach(() => {
  f.detached = false;
  f.agents = new Map();
  useSidebarOrderStore.setState({
    projectOrder: [],
    pinnedProjectKeys: [],
    pinnedWorkspaceOrder: [],
    workspaceOrderByProject: {},
  });
  useWorkspaceLayoutStore.setState({ pinnedAgentIdsByWorkspace: {} });
});
afterEach(() => vi.useRealTimers());

test("pins and every list order round-trip through the existing stores", () => {
  f.agents.set("chat", { workspaceId: "ws" });
  useSidebarOrderStore.setState({
    projectOrder: ["b", "a"],
    pinnedProjectKeys: ["a"],
    pinnedWorkspaceOrder: ["host:two", "host:one"],
    workspaceOrderByProject: { a: ["host:two", "host:one"] },
  });
  useWorkspaceLayoutStore.setState({
    pinnedAgentIdsByWorkspace: { "host:ws": new Set(["chat"]) },
  });
  const original = readListPreferences();
  const entries: SidebarSyncEntries = Object.fromEntries(
    Object.entries(original).map(([key, value]) => [key, { value, clock: 1, sourceId: "o" }]),
  );
  useSidebarOrderStore.setState({
    projectOrder: [],
    pinnedProjectKeys: [],
    pinnedWorkspaceOrder: [],
    workspaceOrderByProject: {},
  });
  useWorkspaceLayoutStore.setState({ pinnedAgentIdsByWorkspace: {} });
  applyListPreferences(entries);
  expect(readListPreferences()).toEqual(original);
});

test("a document that says nothing about pins or order clears neither", () => {
  useSidebarOrderStore.setState({ projectOrder: ["a"], pinnedProjectKeys: ["a"] });
  applyListPreferences({});
  expect(useSidebarOrderStore.getState().projectOrder).toEqual(["a"]);
  expect(useSidebarOrderStore.getState().pinnedProjectKeys).toEqual(["a"]);
});

test("an unpin removes only that pin", () => {
  useSidebarOrderStore.setState({ pinnedProjectKeys: ["a", "b"] });
  applyListPreferences({ [k("pin", "project", "a")]: entry(null) });
  expect(useSidebarOrderStore.getState().pinnedProjectKeys).toEqual(["b"]);
});

test("a chat pin waits until the chat is visible on its host", () => {
  const entries = { [k("pin", "chat", "host:ws", "chat")]: entry(true) };
  applyListPreferences(entries);
  expect(useWorkspaceLayoutStore.getState().pinnedAgentIdsByWorkspace).toEqual({});
  f.agents.set("chat", { workspaceId: "ws" });
  applyListPreferences(entries);
  expect(useWorkspaceLayoutStore.getState().pinnedAgentIdsByWorkspace["host:ws"]).toEqual(
    new Set(["chat"]),
  );
});

test("projects only this device knows about survive a synced order", () => {
  useSidebarOrderStore.setState({
    projectOrder: ["mine", "a", "b"],
    workspaceOrderByProject: { a: ["host:new", "host:one"] },
  });
  applyListPreferences({
    [projects]: entry(["b", "a"]),
    [k("order", "workspaces", "a")]: entry(["host:one"]),
  });
  expect(useSidebarOrderStore.getState().projectOrder).toEqual(["b", "a", "mine"]);
  expect(useSidebarOrderStore.getState().workspaceOrderByProject.a).toEqual([
    "host:new",
    "host:one",
  ]);
});

test.each([
  [projects, null, ["a", "b"], true],
  [projects, ["a", "b"], ["a", "b", "c"], true],
  [k("order", "workspaces", "p"), ["b"], ["a", "b"], true],
  [projects, ["a", "b"], ["b", "a"], false],
  [projects, ["a", "b"], ["c", "b", "a"], false],
  [projects, ["a", "b"], ["a"], false],
  [projects, ["a"], null, false],
  [k("order", "pinnedWorkspaces"), null, ["b", "a"], false],
  [k("pin", "project", "a"), null, true, false],
])("local growth of %s from %j to %j is %s", (key, before, after, expected) => {
  expect(isLocalListGrowth(key, before, after)).toBe(expected);
});

test("a detached window neither reads nor applies pins and order", () => {
  f.detached = true;
  useSidebarOrderStore.setState({ projectOrder: ["a"], pinnedProjectKeys: ["a"] });
  expect(readListPreferences()).toEqual({});
  applyListPreferences({ [projects]: entry(["z"]), [k("pin", "project", "a")]: entry(null) });
  expect(useSidebarOrderStore.getState().projectOrder).toEqual(["a"]);
  expect(useSidebarOrderStore.getState().pinnedProjectKeys).toEqual(["a"]);
});

test("what an account saved converts to pins and orders, without unpinned chats", () => {
  expect(
    preferencesFromAccountLists({
      a: { kind: "order", scope: "projects", keys: ["b", "a"] },
      b: { kind: "order", scope: "pinnedProjects", keys: ["a"] },
      c: { kind: "order", scope: "pinnedWorkspaces", keys: [] },
      d: { kind: "order", scope: "workspaces", projectKey: "a", keys: ["host:one"] },
      e: {
        kind: "chat",
        workspaceKey: "host:ws",
        agentId: "pinned",
        open: true,
        hidden: false,
        pinned: true,
      },
      f: {
        kind: "chat",
        workspaceKey: "host:ws",
        agentId: "closed",
        open: false,
        hidden: true,
        pinned: false,
      },
    }),
  ).toEqual({
    [projects]: ["b", "a"],
    [k("pin", "project", "a")]: true,
    [k("order", "workspaces", "a")]: ["host:one"],
    [k("pin", "chat", "host:ws", "pinned")]: true,
  });
});

function sharedHost() {
  let stored: SidebarSyncEntries | undefined;
  return {
    client: {
      isConnected: true,
      exchangeSidebarSync: async (changes: SidebarSyncEntries, seed?: SidebarSyncEntries) => {
        stored = mergeSidebarEntries(stored ?? seed ?? {}, changes);
        return { entries: structuredClone(stored), lists: true };
      },
    },
    clientGeneration: 1,
    supported: true,
    lists: true,
    read: () => stored ?? {},
  };
}
function connect(host: SidebarSyncHost, sourceId: string, saved: SidebarSyncEntries = {}) {
  let durable = saved;
  const engine = startSidebarSync({
    sourceId,
    read: readListPreferences,
    apply: applyListPreferences,
    entries: () => durable,
    save: (entries) => {
      durable = entries;
    },
    hosts: () => ({ host }),
    subscribe: subscribeListPreferences,
    subscribeHosts: () => () => {},
    status: () => {},
    keepLocal: (key, before, after) =>
      isSidebarListKey(key) && isLocalListGrowth(key, before, after),
  });
  return { engine, saved: () => durable };
}

test("a newly installed device takes the saved order and never replaces it with its default", async () => {
  vi.useFakeTimers();
  const host = sharedHost();
  await host.client.exchangeSidebarSync({ [projects]: entry(["c", "a", "b"], 50) });
  const phone = connect(host, "phone");
  // The sidebar discovers projects and lists them in its default order before sync answers.
  useSidebarOrderStore.getState().setProjectOrder(["a", "b", "c"]);
  await vi.advanceTimersByTimeAsync(5000);
  expect(host.read()[projects]).toEqual(entry(["c", "a", "b"], 50));
  expect(useSidebarOrderStore.getState().projectOrder).toEqual(["c", "a", "b"]);
  // An actual drag is stamped and reaches the host.
  useSidebarOrderStore.getState().setProjectOrder(["b", "c", "a"]);
  await vi.advanceTimersByTimeAsync(5000);
  expect(host.read()[projects]?.value).toEqual(["b", "c", "a"]);
  phone.engine.close();
});

test("values from before the upgrade fill gaps and never beat an existing entry", async () => {
  vi.useFakeTimers();
  const host = sharedHost();
  const device = connect(host, "laptop", { [projects]: entry(["b", "a"], 7) });
  device.engine.offer({ [projects]: ["a", "b"], [k("pin", "project", "a")]: true });
  expect(device.saved()[projects]).toEqual(entry(["b", "a"], 7));
  expect(device.saved()[k("pin", "project", "a")]).toEqual(entry(true, 0, "laptop"));
  expect(useSidebarOrderStore.getState().pinnedProjectKeys).toEqual(["a"]);
  await vi.advanceTimersByTimeAsync(5000);
  expect(host.read()[k("pin", "project", "a")]).toEqual(entry(true, 0, "laptop"));
  device.engine.close();
});

test("an offered value that would overflow the host's document is left out", () => {
  const device = connect(sharedHost(), "laptop");
  const huge = Array.from({ length: 1024 }, (_, i) => `${i}-${"x".repeat(400)}`);
  device.engine.offer({ [projects]: huge, [k("pin", "project", "a")]: true });
  expect(Object.keys(device.saved())).toEqual([k("pin", "project", "a")]);
  device.engine.close();
});

test("a pin and its later unpin reach the host as separate entries", async () => {
  vi.useFakeTimers();
  const host = sharedHost();
  const device = connect(host, "laptop");
  await vi.advanceTimersByTimeAsync(1000);
  useSidebarOrderStore.getState().toggleProjectPinned("a");
  await vi.advanceTimersByTimeAsync(5000);
  expect(host.read()[k("pin", "project", "a")]?.value).toBe(true);
  useSidebarOrderStore.getState().toggleProjectPinned("a");
  await vi.advanceTimersByTimeAsync(5000);
  expect(host.read()[k("pin", "project", "a")]?.value).toBeNull();
  device.engine.close();
});

test("another person's computer is neither given pins and order nor believed about them", async () => {
  vi.useFakeTimers();
  const mine = sharedHost();
  // A computer someone gave Full Access to, holding their own pin. It hands over everything it has.
  const theirs = { ...sharedHost(), lists: false };
  const theirPin = k("pin", "project", "theirs");
  await theirs.client.exchangeSidebarSync({ [theirPin]: entry(true, 9, "them") });
  const saved = [
    { serverId: "mine", accountPaired: true },
    { serverId: "theirs", accountPaired: false },
  ];
  expect(saved.map((host) => isOwnComputer(host.serverId, null, saved))).toEqual([true, false]);
  expect(isOwnComputer("this-computer", "this-computer", saved)).toBe(true);
  useSidebarOrderStore.getState().setProjectOrder(["a", "b"]);
  useSidebarOrderStore.getState().toggleProjectPinned("a");
  let durable: SidebarSyncEntries = {};
  const phases: string[] = [];
  const engine = startSidebarSync({
    sourceId: "laptop",
    read: readListPreferences,
    apply: applyListPreferences,
    entries: () => durable,
    save: (entries) => {
      durable = entries;
    },
    hosts: () => ({ mine, theirs }),
    subscribe: subscribeListPreferences,
    subscribeHosts: () => () => {},
    status: (phase) => phases.push(phase),
  });
  // The first-run upload, a later edit and every read in between.
  engine.offer(readListPreferences());
  await vi.advanceTimersByTimeAsync(5000);
  useSidebarOrderStore.getState().toggleProjectPinned("b");
  await vi.advanceTimersByTimeAsync(5000);
  expect(mine.read()[k("pin", "project", "b")]?.value).toBe(true);
  expect(Object.keys(theirs.read())).toEqual([theirPin]);
  expect(durable[theirPin]).toBeUndefined();
  expect(useSidebarOrderStore.getState().pinnedProjectKeys).toEqual(["a", "b"]);
  expect(phases.at(-1)).toBe("synced");
  engine.close();
});
