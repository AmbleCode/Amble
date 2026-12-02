import { describe, expect, it, vi } from "vitest";
import { openScopedEvidenceModel, type EvidenceReadContext, type EvidenceViewScope } from "./model";

const scope: EvidenceViewScope = {
  computerId: "computer",
  projectId: "project",
  workspaceId: "workspace",
  agentId: "agent",
  runId: "run",
};
const context: EvidenceReadContext = {
  scope,
  active: true,
  connected: true,
  supported: true,
  canRead: true,
};
const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
describe("scoped runtime evidence model", () => {
  it("reads once on opening and only refreshes explicitly", async () => {
    const read = vi.fn(async (selected: EvidenceViewScope) => ({
      scope: selected,
      data: "evidence",
    }));
    const model = openScopedEvidenceModel(read);
    model.setContext(context);
    await settle();
    model.setContext({ ...context });
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    expect(model.getState()).toMatchObject({ status: "ready", report: { data: "evidence" } });
    await model.refresh();
    expect(read).toHaveBeenCalledTimes(2);
    model.close();
  });
  it("rejects a late previous run response and preserves current selection", async () => {
    const first = deferred<{ scope: EvidenceViewScope; data: string }>();
    const model = openScopedEvidenceModel(async (selected) =>
      selected.runId === "run" ? first.promise : { scope: selected, data: "new" },
    );
    model.setContext(context);
    model.setContext({ ...context, scope: { ...scope, runId: "new-run" } });
    await settle();
    first.resolve({ scope, data: "old" });
    await settle();
    expect(model.getState().report).toMatchObject({ scope: { runId: "new-run" }, data: "new" });
    model.close();
  });
  it.each(["active", "connected", "supported", "canRead"] as const)(
    "cancels and clears data when %s becomes false",
    async (field) => {
      const response = deferred<{ scope: EvidenceViewScope }>();
      let signal: AbortSignal | undefined;
      const model = openScopedEvidenceModel(async (_scope, nextSignal) => {
        signal = nextSignal;
        return response.promise;
      });
      model.setContext(context);
      model.setContext({ ...context, [field]: false });
      expect(signal?.aborted).toBe(true);
      response.resolve({ scope });
      await settle();
      expect(model.getState().report).toBeNull();
      expect(model.getState().pending).toBe(false);
      const statuses = {
        canRead: "denied",
        active: "idle",
        connected: "unavailable",
        supported: "unavailable",
      };
      expect(model.getState().status).toBe(statuses[field]);
      model.close();
    },
  );
  it("does not read disconnected, hidden, denied or unsupported contexts", async () => {
    const read = vi.fn(async () => ({ scope }));
    const model = openScopedEvidenceModel(read);
    for (const field of ["active", "connected", "supported", "canRead"] as const) {
      model.setContext({ ...context, [field]: false });
      await model.refresh();
    }
    expect(read).not.toHaveBeenCalled();
    model.close();
  });
  it("rejects wrong-scope data and raw provider errors", async () => {
    const model = openScopedEvidenceModel(async () => ({
      scope: { ...scope, projectId: "other" },
    }));
    model.setContext(context);
    await settle();
    expect(model.getState()).toMatchObject({ status: "failed", report: null });
    const broken = openScopedEvidenceModel(async (): Promise<{ scope: EvidenceViewScope }> => {
      throw new Error("secret source path");
    });
    broken.setContext(context);
    await settle();
    expect(broken.getState().error).not.toContain("secret");
    model.close();
    broken.close();
  });
  it("deduplicates refresh/diagnostic dispatch and fences close races", async () => {
    const response = deferred<{ scope: EvidenceViewScope }>();
    const read = vi.fn(async () => response.promise);
    const model = openScopedEvidenceModel(read);
    model.setContext(context);
    void model.refresh();
    expect(read).toHaveBeenCalledOnce();
    model.close();
    response.resolve({ scope });
    await settle();
    expect(model.getState()).toMatchObject({ status: "idle", report: null, pending: false });
  });
});
