import { describe, expect, it } from "vitest";
import {
  OWNERSHIP_LABEL,
  WORKER_LIMIT_LABEL,
  configuredWorkerLimit,
  reserveDispatch,
  selectDispatchModel,
} from "./index.js";

const parent = {
  id: "parent",
  cwd: process.cwd(),
  lifecycle: "running",
  labels: { [WORKER_LIMIT_LABEL]: "2" },
};
const worker = (id: string, lifecycle = "running", labels: Record<string, string> = {}) => ({
  id,
  cwd: parent.cwd,
  lifecycle,
  labels: { "paseo.parent-agent-id": parent.id, ...labels },
});
const ownership = (kind: string, value: string) => ({
  [OWNERSHIP_LABEL]: JSON.stringify([{ kind, value }]),
});
const saved = [
  { provider: "opencode", model: "vendor/model/a" },
  { provider: "opencode", model: "vendor/model/b" },
];

describe("managed dispatch", () => {
  it("has no implicit worker ceiling, including concurrent reservations", () => {
    const workers = Array.from({ length: 100 }, (_, index) => worker(`child-${index}`));
    const input = {
      owner: {},
      parent: { ...parent, labels: {} },
      workers,
      labels: {},
      cwd: parent.cwd,
    };
    const releases = Array.from({ length: 20 }, () => reserveDispatch(input));
    for (const release of releases) release();
    expect(() => reserveDispatch({ ...input, maxWorkers: 100 })).toThrow(
      "Worker limit 100 reached",
    );
    reserveDispatch({ ...input, maxWorkers: 101 })();
  });
  it("preserves explicit legacy limits and lets an explicit unlimited choice override them", () => {
    expect(configuredWorkerLimit()).toBeNull();
    expect(configuredWorkerLimit({ maxWorkers: 2 })).toBe(2);
    expect(configuredWorkerLimit({ maxWorkers: 2, maxConcurrentWorkers: null })).toBeNull();
    expect(configuredWorkerLimit({ maxWorkers: 2, maxConcurrentWorkers: 30 })).toBe(30);
  });
  it("does not count a parent pending permission as another managed child", () => {
    const waitingParent = { ...parent, pendingPermissions: { size: 1 }, labels: {} };
    reserveDispatch({
      owner: {},
      parent: waitingParent,
      workers: [waitingParent],
      labels: {},
      cwd: parent.cwd,
      maxWorkers: 1,
    })();
  });
  it("selects exact saved slash IDs in saved order and balances active workers", () => {
    expect(selectDispatchModel("opencode", saved, [])).toBe("opencode/vendor/model/a");
    expect(
      selectDispatchModel("opencode", saved, [
        { ...worker("one"), provider: "opencode", config: { model: "vendor/model/a" } },
      ]),
    ).toBe("opencode/vendor/model/b");
  });
  it("never replaces an explicit model and refuses unavailable saved selection", () => {
    expect(selectDispatchModel("opencode/explicit/model", saved, [])).toBe(
      "opencode/explicit/model",
    );
    expect(() => selectDispatchModel("codex", saved, [])).toThrow("No saved helper model");
  });
  it("inherits the runtime model before configuration, preserving provider identity and model slashes", () => {
    const caller = {
      provider: "codex-work-account",
      config: { model: "older-model" },
      runtimeInfo: { model: "vendor/current/model" },
    };
    for (const input of [undefined, caller.provider])
      expect(selectDispatchModel(input, [], [], undefined, caller)).toBe(
        "codex-work-account/vendor/current/model",
      );
    expect(selectDispatchModel("codex/explicit/model", [], [], undefined, caller)).toBe(
      "codex/explicit/model",
    );
  });
  it("uses a runtime-reported model with configuration unset, or a known explicit launch model", () => {
    expect(
      selectDispatchModel(undefined, [], [], undefined, {
        provider: "codex",
        config: {},
        runtimeInfo: { model: "gpt-6.1-sol" },
      }),
    ).toBe("codex/gpt-6.1-sol");
    expect(
      selectDispatchModel("codex", [], [], undefined, {
        provider: "codex",
        config: { model: "gpt-6.1-sol" },
      }),
    ).toBe("codex/gpt-6.1-sol");
  });
  it("fails closed without a known current model or for a different requested provider", () => {
    for (const model of [undefined, null, "", "   ", "default"])
      expect(() =>
        selectDispatchModel(undefined, [], [], undefined, {
          provider: "codex",
          runtimeInfo: { model },
        }),
      ).toThrow("AGENT_MULTITASK_SAVED_MODEL_UNAVAILABLE");
    expect(() =>
      selectDispatchModel("codex", [], [], undefined, {
        provider: "codex-work-account",
        runtimeInfo: { model: "gpt-6.1-sol" },
      }),
    ).toThrow("No saved helper model");
    expect(() => selectDispatchModel(undefined, [], [])).toThrow("No saved helper model");
  });
  it("selects enabled saved helpers before caller inheritance, preserving order and load", () => {
    const caller = { provider: "codex", runtimeInfo: { model: "gpt-6.1-sol" } };
    expect(selectDispatchModel(undefined, saved, [], undefined, caller)).toBe(
      "opencode/vendor/model/a",
    );
    expect(
      selectDispatchModel(
        undefined,
        saved,
        [{ ...worker("one"), provider: "opencode", config: { model: "vendor/model/a" } }],
        undefined,
        caller,
      ),
    ).toBe("opencode/vendor/model/b");
    expect(() => selectDispatchModel("codex", saved, [], undefined, caller)).toThrow(
      "No saved helper model",
    );
  });
  it("reserves pending creates across tool sessions and releases failed attempts", () => {
    const owner = {};
    const input = { owner, parent, workers: [worker("one")], labels: {}, cwd: parent.cwd };
    const release = reserveDispatch(input);
    expect(() => reserveDispatch(input)).toThrow("Worker limit 2 reached");
    release();
    release();
    reserveDispatch(input)();
  });
  it("enforces saved owner limits even when labels are absent or try to increase the cap", () => {
    const input = {
      owner: {},
      parent: { ...parent, labels: {} },
      workers: [worker("one")],
      labels: {},
      cwd: parent.cwd,
      maxWorkers: 1,
    };
    expect(() => reserveDispatch(input)).toThrow("Worker limit 1 reached");
    expect(() =>
      reserveDispatch({ ...input, parent: { ...parent, labels: { [WORKER_LIMIT_LABEL]: "64" } } }),
    ).toThrow("Worker limit 1 reached");
    expect(() =>
      reserveDispatch({
        ...input,
        maxWorkers: 10,
        parent: { ...parent, labels: { [WORKER_LIMIT_LABEL]: "1" } },
      }),
    ).toThrow("Worker limit 1 reached");
    reserveDispatch({ ...input, maxWorkers: 11 })();
    for (const maxWorkers of [0, -1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => reserveDispatch({ ...input, maxWorkers })).toThrow("Saved worker limit must");
    }
  });
  it("balances pending saved-model creates across sessions", () => {
    const owner = {};
    const release = reserveDispatch({
      owner,
      parent,
      workers: [],
      labels: {},
      cwd: parent.cwd,
      providerModel: "opencode/vendor/model/a",
    });
    expect(selectDispatchModel("opencode", saved, [], owner)).toBe("opencode/vendor/model/b");
    release();
    expect(selectDispatchModel("opencode", saved, [], owner)).toBe("opencode/vendor/model/a");
  });
  it("does not count idle, errored, closed or archived workers but retains pending permissions", () => {
    const input = {
      owner: {},
      parent: { ...parent, labels: { [WORKER_LIMIT_LABEL]: "1" } },
      workers: [
        worker("idle", "idle"),
        worker("error", "error"),
        worker("closed", "closed"),
        { ...worker("archived"), archivedAt: new Date() },
      ],
      labels: {},
      cwd: parent.cwd,
    };
    reserveDispatch(input)();
    expect(() =>
      reserveDispatch({
        ...input,
        workers: [{ ...worker("permission", "idle"), pendingPermissions: { size: 1 } }],
      }),
    ).toThrow("Worker limit 1 reached");
  });
  it("denies overlapping path claims, allows siblings and releases completed ownership", () => {
    const input = {
      owner: {},
      parent,
      workers: [worker("one", "running", ownership("worktree", "src"))],
      labels: ownership("file", "src/feature.ts"),
      cwd: parent.cwd,
    };
    expect(() => reserveDispatch(input)).toThrow("Ownership conflict with agent 'one'");
    reserveDispatch({ ...input, labels: ownership("file", "src-other/feature.ts") })();
    reserveDispatch({ ...input, workers: [worker("one", "idle", ownership("worktree", "src"))] })();
  });
  it("denies overlapping host ports and pending ownership, without conferring authority", () => {
    const input = {
      owner: {},
      parent,
      workers: [],
      labels: ownership("port", "8080"),
      cwd: parent.cwd,
    };
    const release = reserveDispatch(input);
    expect(() => reserveDispatch({ ...input, parent: { ...parent, id: "other" } })).toThrow(
      "Ownership conflict",
    );
    release();
    reserveDispatch(input)();
  });
  it("rejects malformed configuration and claims before reservation", () => {
    const input = { owner: {}, parent, workers: [], labels: {}, cwd: parent.cwd };
    expect(() =>
      reserveDispatch({ ...input, parent: { ...parent, labels: { [WORKER_LIMIT_LABEL]: "0" } } }),
    ).toThrow("Worker limit must");
    expect(() => reserveDispatch({ ...input, labels: { [OWNERSHIP_LABEL]: "invalid" } })).toThrow(
      "JSON array",
    );
    expect(() => reserveDispatch({ ...input, labels: ownership("permission", "all") })).toThrow(
      "Invalid dispatch ownership",
    );
  });
});
