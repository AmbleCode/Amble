import { describe, expect, it, vi } from "vitest";
import { DEFAULT_APP_SETTINGS, normalizeAppSettings } from "@/hooks/use-settings/storage";
import {
  comparisonAccess,
  comparisonEntry,
  integrationGuard,
  openComparisonModel,
  type Comparison,
  type ComparisonPorts,
  type ComparisonScope,
} from "./model";

const scope: ComparisonScope = {
  serverId: "host",
  workspaceId: "target",
  projectId: "project",
  cwd: "/repo",
};
const head = "a".repeat(40);
const clean = { head, branch: "main", dirty: false, inProgress: false };
const profile = {
  id: "profile",
  name: "Configured agent",
  provider: "codex",
  model: "configured-model",
  modeId: "plan",
};

function fixture() {
  const history: Comparison[] = [];
  const order: string[] = [];
  let next = 0;
  let enabled = true;
  let allowed = true;
  let sourceHead = head;
  const branches = new Map<string, string>();
  const ports: ComparisonPorts = {
    canRead: () => allowed,
    canWrite: () => allowed && enabled,
    providerAllowed: () => true,
    newId: () => `${(++next).toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`,
    now: () => "2026-10-23T00:00:00.000Z",
    storage: {
      load: vi.fn(async () => ({
        records: history,
        draft: { task: "", profiles: ["", ""] as [string, string] },
      })),
      save: vi.fn(async (record) => {
        order.push(`save:${record.phase}`);
        history.unshift(record);
      }),
      saveDraft: vi.fn(async () => undefined),
    },
    snapshot: vi.fn(async (workspaceId) =>
      workspaceId === scope.workspaceId
        ? clean
        : { ...clean, head: sourceHead, branch: branches.get(workspaceId) ?? null },
    ),
    prepare: vi.fn(async ({ run }) => {
      order.push(`prepare:${run.workspaceId}`);
      branches.set(run.workspaceId, run.branch);
      return { workspaceId: run.workspaceId, cwd: `/worktrees/${run.workspaceId}` };
    }),
    launch: vi.fn(async () => {
      order.push("launch");
    }),
    observe: vi.fn(async () => ({ status: "idle" as const, busy: false })),
    stop: vi.fn(async () => undefined),
    integrate: vi.fn(async () => undefined),
    archive: vi.fn(async () => undefined),
  };
  const model = openComparisonModel(scope, ports);
  const start = async () => {
    await model.load();
    model.setDraft({ task: "Implement the same task", profiles: [profile.id, profile.id] });
    await model.start([profile, profile]);
  };
  return {
    ports,
    model,
    start,
    order,
    setEnabled: (value: boolean) => {
      enabled = value;
    },
    setAllowed: (value: boolean) => {
      allowed = value;
    },
    setSourceHead: (value: string) => {
      sourceHead = value;
    },
  };
}

describe("device opt-in and Developer access", () => {
  it("defaults off for fresh, missing and malformed stored preferences", () => {
    expect(DEFAULT_APP_SETTINGS.compareImplementationsEnabled).toBe(false);
    expect(normalizeAppSettings({}).compareImplementationsEnabled).toBe(false);
    expect(
      normalizeAppSettings({ compareImplementationsEnabled: "yes" }).compareImplementationsEnabled,
    ).toBe(false);
    expect(
      normalizeAppSettings({ compareImplementationsEnabled: true }).compareImplementationsEnabled,
    ).toBe(true);
  });
  it("hides the start entry while off and retains a saved read-only entry", () => {
    expect(comparisonEntry(false, false, true)).toBeNull();
    expect(comparisonEntry(false, true, true)).toBe("saved");
    expect(comparisonEntry(true, true, true)).toBe("start");
    expect(comparisonEntry(true, true, false)).toBeNull();
  });
  it("denies app-only, missing permissions, missing project and older hosts", () => {
    const valid = {
      connected: true,
      workspacePresent: true,
      projectPresent: true,
      permissions: ["workspace.read", "workspace.write", "workspace.manage"],
      features: { gitTools: true, workspaceMultiplicity: true },
    };
    expect(comparisonAccess(valid)).toBe(true);
    expect(comparisonAccess({ ...valid, permissions: ["workspace.read"] })).toBe(false);
    expect(comparisonAccess({ ...valid, permissions: undefined })).toBe(false);
    expect(comparisonAccess({ ...valid, projectPresent: false })).toBe(false);
    expect(comparisonAccess({ ...valid, connected: false })).toBe(false);
    expect(comparisonAccess({ ...valid, features: {} })).toBe(false);
  });
});

describe("two-run pairing", () => {
  it("persists identities, prepares both at one base, then launches exactly two identical tasks", async () => {
    const f = fixture();
    await f.start();
    const record = f.model.getState().records[0]!;
    expect(f.order[0]).toBe("save:preparing");
    expect(f.order.filter((event) => event.startsWith("prepare:")).length).toBe(2);
    expect(f.order.indexOf("launch")).toBeGreaterThan(
      f.order.map((event) => event.startsWith("prepare:")).lastIndexOf(true),
    );
    expect(f.ports.launch).toHaveBeenCalledTimes(2);
    const launches = vi.mocked(f.ports.launch).mock.calls.map(([input]) => input);
    expect(launches.map((input) => input.comparison.task)).toEqual([
      "Implement the same task",
      "Implement the same task",
    ]);
    expect(launches.map((input) => input.comparison.baseHead)).toEqual([head, head]);
    expect(record.runs[0].workspaceId).not.toBe(record.runs[1].workspaceId);
    expect(record.phase).toBe("running");
    expect(f.ports.integrate).not.toHaveBeenCalled();
    expect(f.ports.archive).not.toHaveBeenCalled();
  });
  it("does not start a provider if the second worktree fails; no rollback deletes work", async () => {
    const f = fixture();
    vi.mocked(f.ports.prepare)
      .mockImplementationOnce(async ({ run }) => ({ workspaceId: run.workspaceId, cwd: "/first" }))
      .mockRejectedValueOnce(new Error("host unavailable"));
    // Preserve the first worktree's expected branch observation for this refusal path.
    vi.mocked(f.ports.snapshot).mockImplementation(async (id) =>
      id === scope.workspaceId
        ? clean
        : { ...clean, branch: f.model.getState().records[0]!.runs[0].branch },
    );
    await f.start();
    expect(f.ports.launch).not.toHaveBeenCalled();
    expect(f.model.getState().records[0]!.phase).toBe("unknown");
    expect(f.ports.archive).not.toHaveBeenCalled();
  });
  it("rejects duplicate directories and a changed starting commit", async () => {
    const f = fixture();
    vi.mocked(f.ports.prepare).mockResolvedValue({
      workspaceId: "wrong-workspace",
      cwd: scope.cwd,
    });
    await f.start();
    expect(f.ports.launch).not.toHaveBeenCalled();
    expect(f.model.getState().error).toBe("COMPARE_ISOLATION_REQUIRED");
    const changed = fixture();
    changed.setSourceHead("b".repeat(40));
    await changed.start();
    expect(changed.model.getState().error).toBe("COMPARE_BASE_CHANGED");
    expect(changed.ports.launch).not.toHaveBeenCalled();
  });
  it("stops dispatch on switch-off between worktrees and preserves allocations", async () => {
    const f = fixture();
    const prepare = f.ports.prepare;
    vi.mocked(f.ports.prepare).mockImplementationOnce(async (input) => {
      f.setEnabled(false);
      return { workspaceId: input.run.workspaceId, cwd: "/first" };
    });
    await f.start();
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(f.ports.launch).not.toHaveBeenCalled();
    expect(f.model.getState().error).toBe("COMPARE_READ_ONLY");
    expect(f.ports.archive).not.toHaveBeenCalled();
  });
  it("blocks side effects after a persistence failure", async () => {
    const f = fixture();
    vi.mocked(f.ports.storage.save).mockRejectedValue(new Error("disk"));
    await f.start();
    expect(f.ports.prepare).not.toHaveBeenCalled();
    expect(f.ports.launch).not.toHaveBeenCalled();
  });
  it("does not duplicate a pending pair on double submit or an unknown outcome", async () => {
    const f = fixture();
    await f.start();
    await f.model.start([profile, profile]);
    expect(f.ports.launch).toHaveBeenCalledTimes(2);
    expect(f.model.getState().error).toBe("COMPARE_EXISTING_RUNS_UNRESOLVED");
  });
  it("stops only the selected agent", async () => {
    const f = fixture();
    await f.start();
    const record = f.model.getState().records[0]!;
    await f.model.stop(record.id, 1);
    expect(f.ports.stop).toHaveBeenCalledExactlyOnceWith(record.runs[1]);
    expect(f.ports.archive).not.toHaveBeenCalled();
  });
  it("reconciles an uncertain creation by reading saved IDs without replaying writes", async () => {
    const f = fixture();
    vi.mocked(f.ports.launch)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("lost response"));
    await f.start();
    const record = f.model.getState().records[0]!;
    expect(record.phase).toBe("unknown");
    await f.model.refresh(record.id);
    expect(f.model.getState().records[0]!.phase).toBe("review");
    expect(f.ports.launch).toHaveBeenCalledTimes(2);
    expect(f.ports.prepare).toHaveBeenCalledTimes(2);
  });
  it("does not let late hydration replace an edited draft", async () => {
    const f = fixture();
    let complete:
      | ((value: Awaited<ReturnType<ComparisonPorts["storage"]["load"]>>) => void)
      | undefined;
    vi.mocked(f.ports.storage.load).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const old = f.model.load();
    await f.model.load();
    f.model.setDraft({ task: "Newer draft", profiles: ["", ""] });
    complete?.({ records: [], draft: { task: "Old draft", profiles: ["", ""] } });
    await old;
    expect(f.model.getState().draft.task).toBe("Newer draft");
  });
});

describe("explicit selection and independent cleanup", () => {
  async function reviewed() {
    const f = fixture();
    await f.start();
    f.setSourceHead("b".repeat(40));
    await f.model.refresh(f.model.getState().records[0]!.id);
    return f;
  }
  it("requires confirmation, integrates once, and never archives automatically", async () => {
    const f = await reviewed();
    const record = f.model.getState().records[0]!;
    await f.model.use(record.id, 0, false);
    expect(f.ports.integrate).not.toHaveBeenCalled();
    await f.model.use(record.id, 0, true);
    expect(f.ports.integrate).toHaveBeenCalledExactlyOnceWith(record.runs[0], "main");
    expect(f.model.getState().records[0]!.phase).toBe("integrated");
    expect(f.ports.archive).not.toHaveBeenCalled();
    await f.model.use(record.id, 0, true);
    expect(f.ports.integrate).toHaveBeenCalledTimes(1);
  });
  it("refuses active sibling, dirty target, moved target and changed reviewed HEAD", async () => {
    const f = await reviewed();
    const record = f.model.getState().records[0]!;
    const source = { ...clean, branch: record.runs[0].branch, head: "b".repeat(40) };
    const stopped = [
      { status: "idle" as const, busy: false },
      { status: "idle" as const, busy: false },
    ];
    expect(integrationGuard(record, 0, clean, source, stopped)).toBeNull();
    expect(
      integrationGuard(record, 0, clean, source, [{ status: "running", busy: true }, stopped[1]!]),
    ).toBe("COMPARE_RUNS_ACTIVE");
    expect(integrationGuard(record, 0, { ...clean, dirty: true }, source, stopped)).toBe(
      "COMPARE_TARGET_CHANGED",
    );
    expect(integrationGuard(record, 0, { ...clean, head: "c".repeat(40) }, source, stopped)).toBe(
      "COMPARE_TARGET_CHANGED",
    );
    expect(integrationGuard(record, 0, clean, { ...source, head }, stopped)).toBe(
      "COMPARE_REVIEW_CHANGED",
    );
    expect(integrationGuard(record, 0, clean, { ...source, dirty: true }, stopped)).toBe(
      "COMPARE_SOURCE_NOT_CLEAN",
    );
  });
  it("rechecks switch/access after confirmation and before integration", async () => {
    const f = await reviewed();
    f.setEnabled(false);
    await f.model.use(f.model.getState().records[0]!.id, 0, true);
    expect(f.ports.integrate).not.toHaveBeenCalled();
    f.setEnabled(true);
    f.setAllowed(false);
    await f.model.use(f.model.getState().records[0]!.id, 0, true);
    expect(f.ports.integrate).not.toHaveBeenCalled();
  });
  it("retains unknown merge outcomes without replay or deletion", async () => {
    const f = await reviewed();
    const id = f.model.getState().records[0]!.id;
    vi.mocked(f.ports.integrate).mockRejectedValue(new Error("timeout"));
    await f.model.use(id, 1, true);
    await f.model.use(id, 1, true);
    expect(f.ports.integrate).toHaveBeenCalledTimes(1);
    expect(f.model.getState().records[0]!.phase).toBe("unknown");
    expect(f.ports.archive).not.toHaveBeenCalled();
  });
  it("archives only the other run after a separate explicit confirmation", async () => {
    const f = await reviewed();
    const record = f.model.getState().records[0]!;
    await f.model.use(record.id, 0, true);
    await f.model.archiveOther(record.id, false);
    expect(f.ports.archive).not.toHaveBeenCalled();
    await f.model.archiveOther(record.id, true);
    expect(f.ports.archive).toHaveBeenCalledExactlyOnceWith(record.runs[1]);
  });
  it("preserves saved comparisons and draft while off and dispatches nothing", async () => {
    const f = await reviewed();
    const before = f.model.getState();
    f.setEnabled(false);
    await f.model.stop(before.records[0]!.id, 0);
    await f.model.archiveOther(before.records[0]!.id, true);
    f.model.setDraft({ task: "replace", profiles: ["", ""] });
    expect(f.model.getState().records).toEqual(before.records);
    expect(f.model.getState().draft).toEqual(before.draft);
    expect(f.ports.stop).not.toHaveBeenCalled();
    expect(f.ports.archive).not.toHaveBeenCalled();
  });
});
