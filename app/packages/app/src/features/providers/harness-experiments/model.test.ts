import { describe, expect, it, vi } from "vitest";
import type {
  HarnessExperimentSnapshot,
  HarnessExperimentSelectionSnapshot,
  HarnessExperimentKind,
} from "@getpaseo/protocol/harness-experiments";
import { openHarnessExperimentSettings, type HarnessSettingsContext } from "./model";

function snapshot(projectId = "p1", enabled = false): HarnessExperimentSnapshot {
  return {
    projectId,
    enabled,
    version: 1,
    supportedRuntimes: ["amble-ai", "remote-model"],
    lastReport: null,
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function fixture() {
  const client = {
    getHarnessExperiment: vi.fn(async (id: string) => snapshot(id)),
    setHarnessExperiment: vi.fn(async (id: string, input: { enabled: boolean }) =>
      snapshot(id, input.enabled),
    ),
  };
  const context: HarnessSettingsContext = {
    client,
    projectId: "p1",
    active: true,
    connected: true,
    supported: true,
    owner: true,
  };
  return { client, context, model: openHarnessExperimentSettings() };
}
async function settle() {
  await Promise.resolve();
  await Promise.resolve();
}

describe("experimental workflow settings", () => {
  it("opening reads consent without enabling or starting anything", async () => {
    const { model, context, client } = fixture();
    model.setContext(context);
    expect(model.getState().status).toBe("loading");
    await settle();
    expect(model.getState()).toMatchObject({ status: "ready", snapshot: { enabled: false } });
    expect(client.setHarnessExperiment).not.toHaveBeenCalled();
    model.setContext({ ...context });
    expect(client.getHarnessExperiment).toHaveBeenCalledTimes(1);
  });

  it("waits for persisted confirmation and suppresses duplicate toggles", async () => {
    const { model, context, client } = fixture();
    const save = deferred<HarnessExperimentSnapshot>();
    client.setHarnessExperiment.mockReturnValueOnce(save.promise);
    model.setContext(context);
    await settle();
    const pending = model.setEnabled(true);
    await model.setEnabled(true);
    expect(model.getState()).toMatchObject({ status: "saving", snapshot: { enabled: false } });
    expect(client.setHarnessExperiment).toHaveBeenCalledTimes(1);
    save.resolve(snapshot("p1", true));
    await pending;
    expect(model.getState()).toMatchObject({ status: "ready", snapshot: { enabled: true } });
    await model.setEnabled(false);
    expect(model.getState().snapshot?.enabled).toBe(false);
  });

  it("refreshes unknown save outcomes before permitting another write", async () => {
    const { model, context, client } = fixture();
    model.setContext(context);
    await settle();
    client.setHarnessExperiment.mockRejectedValueOnce(new Error("connection lost after commit"));
    await model.setEnabled(true);
    expect(model.getState()).toMatchObject({
      status: "error",
      error: "save_unknown",
      snapshot: { enabled: false },
    });
    await model.setEnabled(true);
    expect(client.setHarnessExperiment).toHaveBeenCalledTimes(1);
    client.getHarnessExperiment.mockResolvedValueOnce(snapshot("p1", true));
    await model.refresh();
    expect(model.getState()).toMatchObject({ status: "ready", snapshot: { enabled: true } });
  });

  it("never lets an old project read overwrite the current project", async () => {
    const { model, context, client } = fixture();
    const old = deferred<HarnessExperimentSnapshot>();
    client.getHarnessExperiment.mockReturnValueOnce(old.promise);
    model.setContext(context);
    model.setContext({ ...context, projectId: "p2" });
    await settle();
    old.resolve(snapshot("p1", true));
    await settle();
    expect(model.getState()).toMatchObject({
      projectId: "p2",
      status: "ready",
      snapshot: { projectId: "p2", enabled: false },
    });
  });

  it("never lets an old save mutate the selected project's view", async () => {
    const { model, context, client } = fixture();
    const save = deferred<HarnessExperimentSnapshot>();
    model.setContext(context);
    await settle();
    client.setHarnessExperiment.mockReturnValueOnce(save.promise);
    const pending = model.setEnabled(true);
    model.setContext({ ...context, projectId: "p2" });
    await settle();
    save.resolve(snapshot("p1", true));
    await pending;
    expect(model.getState()).toMatchObject({
      projectId: "p2",
      status: "ready",
      snapshot: { enabled: false },
    });
  });

  it.each([
    [{ active: false }, "idle", null],
    [{ connected: false }, "blocked", "offline"],
    [{ supported: false }, "blocked", "unsupported"],
    [{ owner: false }, "blocked", "owner"],
    [{ owner: false, supported: false }, "blocked", "owner"],
    [{ projectId: null }, "blocked", "project"],
    [{ client: null }, "blocked", "offline"],
  ] as const)(
    "does not call unavailable or unauthorized contexts: %j",
    async (override, status, reason) => {
      const { model, context, client } = fixture();
      model.setContext({ ...context, ...override });
      await model.setEnabled(true);
      await model.refresh();
      expect(model.getState()).toMatchObject({ status, reason });
      expect(client.getHarnessExperiment).not.toHaveBeenCalled();
      expect(client.setHarnessExperiment).not.toHaveBeenCalled();
    },
  );

  it("ignores replies after the panel hides and reloads when shown", async () => {
    const { model, context, client } = fixture();
    const pending = deferred<HarnessExperimentSnapshot>();
    client.getHarnessExperiment.mockReturnValueOnce(pending.promise);
    model.setContext(context);
    model.deactivate();
    pending.resolve(snapshot("p1", true));
    await settle();
    expect(model.getState().snapshot).toBeNull();
    model.setContext(context);
    await settle();
    expect(client.getHarnessExperiment).toHaveBeenCalledTimes(2);
    expect(model.getState().snapshot?.enabled).toBe(false);
  });

  it("rejects a mismatched scope or invalid response rather than enabling", async () => {
    const { model, context, client } = fixture();
    client.getHarnessExperiment.mockResolvedValueOnce(snapshot("other", true));
    model.setContext(context);
    await settle();
    expect(model.getState()).toMatchObject({ status: "error", error: "load", snapshot: null });
    client.getHarnessExperiment.mockResolvedValueOnce({
      ...snapshot(),
      version: 2,
    } as unknown as HarnessExperimentSnapshot);
    await model.refresh();
    expect(model.getState().status).toBe("error");
  });

  it("returns safe error categories without forwarding server content", async () => {
    const { model, context, client } = fixture();
    client.getHarnessExperiment.mockRejectedValueOnce(
      new Error("HARNESS_EXPERIMENT_DENIED secret outside/path"),
    );
    model.setContext(context);
    await settle();
    expect(model.getState()).toMatchObject({ status: "error", error: "denied" });
    expect(JSON.stringify(model.getState())).not.toContain("secret");
  });

  it("selects one separately acknowledged harness and uses only the negotiated v2 methods", async () => {
    const { model, context, client } = fixture();
    const selected = (
      harness: HarnessExperimentKind = "adaptive",
      enabled = false,
    ): HarnessExperimentSelectionSnapshot => ({
      ...snapshot(),
      version: 2,
      harness,
      enabled,
      projectHarness: enabled ? harness : null,
      projectOccupied: false,
    });
    const getHarnessExperimentSelection = vi.fn(async () => selected());
    const setHarnessExperimentSelection = vi.fn(
      async (_id: string, input: { harness: HarnessExperimentKind; enabled: boolean }) =>
        selected(input.harness, input.enabled),
    );
    model.setContext({
      ...context,
      selectionSupported: true,
      client: { ...client, getHarnessExperimentSelection, setHarnessExperimentSelection },
    });
    await settle();
    const save = deferred<HarnessExperimentSelectionSnapshot>();
    setHarnessExperimentSelection.mockReturnValueOnce(save.promise);
    const pending = model.setHarness("harness2", true);
    await model.setHarness("adaptive", true);
    expect(model.getState()).toMatchObject({
      status: "saving",
      snapshot: { enabled: false, harness: "adaptive" },
    });
    expect(setHarnessExperimentSelection).toHaveBeenCalledTimes(1);
    save.resolve(selected("harness2", true));
    await pending;
    expect(model.getState()).toMatchObject({
      status: "ready",
      snapshot: { enabled: true, harness: "harness2" },
    });
    await model.setHarness("adaptive", true);
    expect(model.getState().snapshot).toMatchObject({ enabled: true, harness: "adaptive" });
    expect(client.getHarnessExperiment).not.toHaveBeenCalled();
    expect(client.setHarnessExperiment).not.toHaveBeenCalled();
  });

  it("handles project conflict without changing acknowledged consent or retrying", async () => {
    const { model, context, client } = fixture();
    let occupied = false;
    const getHarnessExperimentSelection = vi.fn(
      async (): Promise<HarnessExperimentSelectionSnapshot> => ({
        ...snapshot(),
        version: 2,
        harness: "adaptive",
        projectHarness: occupied ? "harness2" : null,
        projectOccupied: occupied,
      }),
    );
    const setHarnessExperimentSelection = vi.fn(
      async (): Promise<HarnessExperimentSelectionSnapshot> => {
        throw new Error("HARNESS_EXPERIMENT_CONFLICT");
      },
    );
    model.setContext({
      ...context,
      selectionSupported: true,
      client: { ...client, getHarnessExperimentSelection, setHarnessExperimentSelection },
    });
    await settle();
    await model.setHarness("harness2", true);
    expect(model.getState()).toMatchObject({
      status: "error",
      error: "conflict",
      snapshot: { enabled: false },
    });
    await model.setHarness("harness2", true);
    expect(setHarnessExperimentSelection).toHaveBeenCalledTimes(1);
    occupied = true;
    await model.refresh();
    expect(model.getState()).toMatchObject({
      status: "ready",
      snapshot: { projectOccupied: true, projectHarness: "harness2" },
    });
    await model.setHarness("adaptive", true);
    expect(setHarnessExperimentSelection).toHaveBeenCalledTimes(1);
  });

  it("Harness² cannot fall back to legacy mutations when selection is unsupported or misconfigured", async () => {
    const { model, context, client } = fixture();
    model.setContext(context);
    await settle();
    await model.setHarness("harness2", true);
    expect(client.setHarnessExperiment).not.toHaveBeenCalled();
    model.setContext({ ...context, selectionSupported: true });
    await settle();
    expect(model.getState().status).toBe("error");
    expect(client.getHarnessExperiment).toHaveBeenCalledTimes(1);
    expect(client.setHarnessExperiment).not.toHaveBeenCalled();
  });
});
