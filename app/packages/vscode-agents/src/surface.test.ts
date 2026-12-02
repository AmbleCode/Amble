import { expect, test, vi } from "vitest";
import { createAgentSurface, editorKey } from "./surface";
import type { AmbleExtensionApi, SharedConnectionInfo } from "../../vscode/src/connection-api";
import type { ViewState, ViewUpdate } from "../../vscode/src/view";

function fixture(options: { runtimeSettings?: boolean } = {}) {
  let connection: SharedConnectionInfo = {
    selected: true,
    scopeKey: "host-a",
    label: "Computer A",
  };
  const listeners = new Set<(info: SharedConnectionInfo) => void>();
  const sessions: Array<ReturnType<typeof makeSession>> = [];
  function makeSession() {
    let state: ViewState = {
      connection: "online",
      agents: [
        {
          id: "same",
          name: "Agent",
          model: "actual-model",
          provider: "codex",
          status: "idle",
          workspaceId: null,
          permissions: [],
        },
      ],
      providers: [],
      workspaces: [],
      selectedAgentId: "same",
    };
    const observers = new Set<(update: ViewUpdate) => void>();
    return {
      snapshot: () => structuredClone(state),
      handle: vi.fn(async () => undefined),
      dispose: vi.fn(async () => undefined),
      subscribe: (listener: (update: ViewUpdate) => void) => {
        observers.add(listener);
        return () => {
          observers.delete(listener);
        };
      },
      emit(update: ViewUpdate) {
        if (update.type === "state") state = update.state;
        for (const listener of observers) listener(update);
      },
    };
  }
  const api = {
    version: 1,
    capabilities: [
      "opaque-host-scope-v1",
      "independent-agent-sessions-v1",
      "agent-model-snapshot-v1",
      "provider-catalog-v1",
      ...(options.runtimeSettings === false ? [] : ["agent-runtime-settings-v1"]),
    ],
    registerAgentExplorer: vi.fn(),
    connection: {
      current: () => connection,
      choose: vi.fn(async () => undefined),
      disconnect: vi.fn(),
      subscribe: (listener: (info: SharedConnectionInfo) => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
    createAgentSession: () => {
      const session = makeSession();
      sessions.push(session);
      return session;
    },
    open: vi.fn(async () => undefined),
  } as AmbleExtensionApi;
  const post = vi.fn(),
    openEditor = vi.fn();
  return {
    api,
    post,
    openEditor,
    sessions,
    select(info: SharedConnectionInfo) {
      connection = info;
      for (const listener of listeners) listener(info);
    },
  };
}

test("surfaces own independent sessions; disposing one neither disconnects nor stops peers", async () => {
  const f = fixture();
  const a = createAgentSurface(f),
    b = createAgentSurface(f);
  await a.receive({ type: "selectAgent", agentId: "same", scopeKey: "host-a" });
  expect(f.sessions[0].handle).toHaveBeenCalledOnce();
  expect(f.sessions[1].handle).not.toHaveBeenCalled();
  await a.dispose();
  expect(f.sessions[0].dispose).toHaveBeenCalledOnce();
  expect(f.sessions[1].dispose).not.toHaveBeenCalled();
  expect(f.api.connection.disconnect).not.toHaveBeenCalled();
  await b.dispose();
});

test("runtime setting actions keep the admitted host scope and reject forged keys and retired hosts", async () => {
  const f = fixture();
  const surface = createAgentSurface(f);
  const change = {
    type: "setAgentSetting",
    agentId: "same",
    setting: "mode",
    value: "plan",
    scopeKey: "host-a",
  };
  await surface.receive(change);
  expect(f.sessions[0].handle).toHaveBeenCalledExactlyOnceWith({
    type: "setAgentSetting",
    agentId: "same",
    setting: "mode",
    value: "plan",
  });
  await surface.receive({ ...change, command: "execute" });
  expect(f.sessions[0].handle).toHaveBeenCalledOnce();
  f.select({ selected: true, scopeKey: "host-b" });
  await surface.receive(change);
  expect(f.sessions[1].handle).not.toHaveBeenCalled();
  await surface.dispose();
});

test("older base Studio keeps conversation actions while new settings never dispatch", async () => {
  const f = fixture({ runtimeSettings: false });
  const surface = createAgentSurface(f);
  for (const action of [
    { type: "selectAgent", agentId: "same" },
    { type: "refresh" },
    { type: "loadOlderHistory", agentId: "same" },
    { type: "send", agentId: "same", text: "Continue", requestId: "send" },
    { type: "stop", agentId: "same" },
    { type: "permission", agentId: "same", requestId: "permission", actionId: "deny" },
    { type: "archive", agentId: "same" },
  ])
    await surface.receive({ ...action, scopeKey: "host-a" });
  expect(f.sessions[0].handle).toHaveBeenCalledTimes(7);
  await surface.receive({
    type: "setAgentSetting",
    agentId: "same",
    setting: "model",
    value: "model-b",
    scopeKey: "host-a",
  });
  expect(f.sessions[0].handle).toHaveBeenCalledTimes(7);
  expect(f.post).toHaveBeenCalledWith(
    expect.objectContaining({ type: "host", runtimeSettingsAvailable: false }),
  );
  await surface.dispose();
});

test("same agent IDs on two hosts never share editor identity or stale actions", async () => {
  const f = fixture();
  const surface = createAgentSurface(f);
  await surface.receive({ type: "openEditor", agentId: "same", scopeKey: "host-a" });
  expect(f.openEditor).toHaveBeenCalledWith("host-a", "same", "Agent");
  expect(editorKey("host-a", "same")).not.toBe(editorKey("host-b", "same"));
  f.select({ selected: true, scopeKey: "host-b", label: "Computer B" });
  await surface.receive({
    type: "send",
    agentId: "same",
    text: "stale text",
    requestId: "old",
    scopeKey: "host-a",
  });
  expect(f.sessions[1].handle).not.toHaveBeenCalled();
  f.post.mockClear();
  f.sessions[0].emit({ type: "sendResult", agentId: "same", requestId: "old", ok: true });
  expect(f.post).not.toHaveBeenCalled();
  await surface.dispose();
});

test("pinned editor never follows another host, and hidden sessions release resources", async () => {
  const f = fixture();
  const surface = createAgentSurface({ ...f, pinned: { scopeKey: "host-a", agentId: "same" } });
  f.select({ selected: true, scopeKey: "host-b", label: "Computer B" });
  expect(f.sessions).toHaveLength(1);
  expect(f.sessions[0].dispose).toHaveBeenCalledOnce();
  surface.setVisible(false);
  f.select({ selected: true, scopeKey: "host-a" });
  expect(f.sessions).toHaveLength(1);
  surface.setVisible(true);
  expect(f.sessions).toHaveLength(2);
  await surface.dispose();
});

test("strict actions and feature allowlist reject injected dispatch and provider changes", async () => {
  const f = fixture();
  const surface = createAgentSurface(f);
  for (const action of [
    { type: "openStudio", execute: "arbitrary" },
    { type: "setModel", model: "other", agentId: "same" },
    { type: "send", agentId: "same", text: "ok", requestId: "r", provider: "other" },
  ])
    await surface.receive({ ...action, scopeKey: "host-a" });
  expect(f.api.open).not.toHaveBeenCalled();
  expect(f.sessions[0].handle).not.toHaveBeenCalled();
  await surface.receive({ type: "openStudio", scopeKey: "host-a" });
  expect(f.api.open).toHaveBeenCalledWith("studio");
  await surface.dispose();
});

test("failed selection retention or listener teardown cannot prevent authority disposal", async () => {
  const f = fixture();
  const create = f.api.createAgentSession;
  f.api.createAgentSession = () => {
    const session = create(),
      subscribe = session.subscribe;
    session.subscribe = (listener) => {
      const stop = subscribe(listener);
      return () => {
        stop();
        throw new Error("session listener failed");
      };
    };
    return session;
  };
  const subscribe = f.api.connection.subscribe;
  f.api.connection.subscribe = (listener) => {
    const stop = subscribe(listener);
    return () => {
      stop();
      throw new Error("connection listener failed");
    };
  };
  const surface = createAgentSurface(f);
  f.sessions[0].snapshot = () => {
    throw new Error("snapshot failed");
  };
  await surface.dispose();
  expect(f.sessions[0].dispose).toHaveBeenCalledOnce();
});

test("an explicit selection cancels missing remembered restoration", async () => {
  const f = fixture();
  const surface = createAgentSurface(f);
  surface.setVisible(false);
  surface.setVisible(true);
  const state = f.sessions[1].snapshot();
  state.agents = [{ ...state.agents[0], id: "new-selection" }];
  state.selectedAgentId = "new-selection";
  await surface.receive({ type: "selectAgent", agentId: "new-selection", scopeKey: "host-a" });
  f.post.mockClear();
  f.sessions[1].emit({ type: "state", state });
  expect(f.post).toHaveBeenLastCalledWith({ type: "state", scopeKey: "host-a", state });
  await surface.dispose();
});

test("first run: Open Studio works with no host selected, and nothing else does", async () => {
  const f = fixture();
  f.select({ selected: false });
  const surface = createAgentSurface(f);
  await surface.receive({ type: "openStudio", scopeKey: undefined });
  expect(f.api.open).toHaveBeenCalledWith("studio");
  f.api.open = vi.fn(async () => undefined);
  await surface.receive({ type: "openDesktop", scopeKey: undefined });
  await surface.receive({ type: "openStudio", scopeKey: "forged" });
  await surface.receive({ type: "openStudio", scopeKey: undefined, execute: "arbitrary" });
  expect(f.api.open).not.toHaveBeenCalled();
  await surface.dispose();
});
