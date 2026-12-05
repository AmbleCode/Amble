import { expect, test, vi } from "vitest";
import {
  createAmbleExtensionApi,
  type PanelControllerPort,
  type SharedConnectionInfo,
} from "./index";
import type { ViewAction, ViewState, ViewUpdate } from "../view";

function fixture() {
  let trusted = true;
  let connection: SharedConnectionInfo = { selected: false };
  const observers = new Set<(info: SharedConnectionInfo) => void>();
  const controllers: Array<{
    controller: PanelControllerPort;
    publish: (update: ViewUpdate) => void;
    detach: ReturnType<typeof vi.fn>;
  }> = [];
  const choose = vi.fn(async () => undefined);
  const disconnect = vi.fn();
  const open = vi.fn(async () => undefined);
  const owned = createAmbleExtensionApi({
    trusted: () => trusted,
    connection: {
      current: () => connection,
      choose,
      disconnect,
      subscribe(listener) {
        observers.add(listener);
        return () => {
          observers.delete(listener);
        };
      },
    },
    createController(publish) {
      const state: ViewState = { connection: "offline", agents: [], providers: [], workspaces: [] };
      const controller = {
        snapshot: () => state,
        handle: vi.fn(async (_action: ViewAction) => undefined),
        dispose: vi.fn(async () => undefined),
      };
      const detach = vi.fn();
      controllers.push({ controller, publish, detach });
      return { controller, detach };
    },
    open,
  });
  return {
    ...owned,
    controllers,
    choose,
    disconnect,
    open,
    observers,
    trust(value: boolean) {
      trusted = value;
    },
    select(info: SharedConnectionInfo) {
      connection = info;
      for (const listener of Array.from(observers)) listener(info);
    },
  };
}

test("both presentations observe the same selection without owning credentials or stopping peers", async () => {
  const f = fixture();
  const first = f.api.createAgentSession();
  const second = f.api.createAgentSession();
  const observe = vi.fn();
  const stop = f.api.connection.subscribe(observe);
  f.select({ selected: true, label: "Windows computer" });
  expect(f.api.connection.current()).toEqual({ selected: true, label: "Windows computer" });
  expect(observe).toHaveBeenCalledWith({ selected: true, label: "Windows computer" });
  expect(Object.keys(f.api)).toEqual([
    "version",
    "capabilities",
    "registerAgentExplorer",
    "connection",
    "createAgentSession",
    "open",
  ]);
  await first.dispose();
  expect(f.controllers[0].detach).toHaveBeenCalledOnce();
  expect(f.controllers[0].controller.dispose).toHaveBeenCalledOnce();
  expect(f.controllers[1].controller.dispose).not.toHaveBeenCalled();
  expect(f.disconnect).not.toHaveBeenCalled();
  await second.handle({ type: "refresh" });
  expect(f.controllers[1].controller.handle).toHaveBeenCalledWith({ type: "refresh" });
  stop();
  await f.dispose();
});

test("state and updates are isolated copies and a failing view does not interrupt another view", async () => {
  const f = fixture();
  const session = f.api.createAgentSession();
  const snapshot = session.snapshot();
  snapshot.connection = "online";
  expect(session.snapshot().connection).toBe("offline");
  session.subscribe(() => {
    throw new Error("bad view");
  });
  session.subscribe((update) => {
    if (update.type === "state") update.state.connection = "denied";
  });
  const observer = vi.fn();
  session.subscribe(observer);
  f.controllers[0].publish({ type: "state", state: session.snapshot() });
  expect(observer).toHaveBeenCalledWith({
    type: "state",
    state: expect.objectContaining({ connection: "offline" }),
  });
  await f.dispose();
});

test("workspace trust is read again at every operation and malformed actions never dispatch", async () => {
  const f = fixture();
  const session = f.api.createAgentSession();
  await expect(session.handle({ type: "refresh", execute: "arbitrary" })).rejects.toThrow(
    "AMBLE_AGENT_PANEL_INVALID_ACTION",
  );
  await expect(f.api.open("arbitrary" as "studio")).rejects.toThrow(
    "AMBLE_EXTENSION_FEATURE_DENIED",
  );
  expect(f.controllers[0].controller.handle).not.toHaveBeenCalled();
  expect(f.open).not.toHaveBeenCalled();
  f.trust(false);
  await expect(session.handle({ type: "refresh" })).rejects.toThrow(
    "AMBLE_EXTENSION_API_UNTRUSTED",
  );
  await expect(f.api.connection.choose()).rejects.toThrow("AMBLE_EXTENSION_API_UNTRUSTED");
  await expect(f.api.open("studio")).rejects.toThrow("AMBLE_EXTENSION_API_UNTRUSTED");
  expect(() => f.api.connection.disconnect()).toThrow("AMBLE_EXTENSION_API_UNTRUSTED");
  expect(() => f.api.createAgentSession()).toThrow("AMBLE_EXTENSION_API_UNTRUSTED");
  expect(f.choose).not.toHaveBeenCalled();
  expect(f.disconnect).not.toHaveBeenCalled();
  await f.dispose();
});

test("all callers await the same owned disposal and late events cannot revive a closed session", async () => {
  const f = fixture();
  const session = f.api.createAgentSession();
  const observer = vi.fn();
  session.subscribe(observer);
  f.api.connection.subscribe(vi.fn());
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.controllers[0].controller.dispose = vi.fn(() => pending);
  const first = f.dispose();
  const second = f.dispose();
  expect(second).toBe(first);
  expect(f.observers.size).toBe(0);
  expect(f.controllers[0].detach).toHaveBeenCalledOnce();
  f.controllers[0].publish({ type: "state", state: session.snapshot() });
  expect(observer).not.toHaveBeenCalled();
  await expect(session.handle({ type: "refresh" })).rejects.toThrow("AMBLE_EXTENSION_API_DISPOSED");
  let finished = false;
  void first.then(() => {
    finished = true;
    return undefined;
  });
  await Promise.resolve();
  expect(finished).toBe(false);
  release();
  await first;
  expect(finished).toBe(true);
  expect(f.controllers[0].controller.dispose).toHaveBeenCalledOnce();
});

test("Explorer delegation is explicit, unregisters on teardown and leaves legacy fallback reachable", async () => {
  const f = fixture();
  const open = vi.fn(async () => undefined);
  expect(await f.openAgentExplorer()).toBe(false);
  const release = f.api.registerAgentExplorer(open);
  expect(await f.openAgentExplorer()).toBe(true);
  expect(open).toHaveBeenCalledOnce();
  release();
  expect(await f.openAgentExplorer()).toBe(false);
  await f.dispose();
});

test("one failing detach or disposal never skips sibling cleanup", async () => {
  const f = fixture();
  f.api.createAgentSession();
  f.api.createAgentSession();
  f.controllers[0].detach.mockImplementation(() => {
    throw new Error("detach");
  });
  f.controllers[0].controller.dispose = vi.fn(async () => {
    throw new Error("dispose");
  });
  await f.dispose();
  expect(f.controllers[0].controller.dispose).toHaveBeenCalledOnce();
  expect(f.controllers[1].controller.dispose).toHaveBeenCalledOnce();
});
