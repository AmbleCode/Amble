import { expect, test, vi } from "vitest";
import { HarnessExperimentSnapshotSchema } from "@getpaseo/protocol/harness-experiments";
import { HarnessExperimentService } from "./service.js";
import type { HarnessRuntimeReport } from "../runtime/index.js";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture(initial: unknown = null) {
  let stored = initial;
  let allowed = true;
  let project: { archivedAt?: string } | null = {};
  const authority = vi.fn(() => {
    if (!allowed) throw new Error("HARNESS_EXPERIMENT_DENIED");
  });
  const read = vi.fn(async () => structuredClone(stored));
  const write = vi.fn(async (value) => {
    stored = structuredClone(value);
  });
  const getProject = vi.fn(async (id: string) => (["p", "q"].includes(id) ? project : null));
  const service = new HarnessExperimentService({ read, write, getProject });
  return {
    service,
    read,
    write,
    authority,
    getProject,
    stored: () => stored,
    revoke: () => {
      allowed = false;
    },
    archive: () => {
      project = { archivedAt: "now" };
    },
    remove: () => {
      project = null;
    },
  };
}
const report = {
  outcome: "selected",
  extraCalls: 2,
  rounds: [{ candidate: 1 }, { candidate: 2 }],
  sourceCount: 3,
  elapsedMs: 50,
  hiddenTrace: "private source and provider output",
  model: "private model",
  provider: "private path",
} as unknown as HarnessRuntimeReport;
test("default off; missing/invalid/version-changed storage never creates consent", async () => {
  for (const initial of [
    null,
    {},
    { version: 2, entries: [] },
    { version: 1, entries: [{ enabled: true }] },
  ]) {
    const f = fixture(initial);
    expect((await f.service.get("owner", "p", f.authority)).enabled).toBe(false);
    expect(await f.service.bind("owner", "p", f.authority)).toBeUndefined();
    expect(f.write).not.toHaveBeenCalled();
  }
});
test("consent persists only for the explicit principal/project and survives a clean restart", async () => {
  const f = fixture();
  expect((await f.service.set("owner", "p", true, f.authority)).enabled).toBe(true);
  expect((await f.service.get("other-owner", "p", f.authority)).enabled).toBe(false);
  expect((await f.service.get("owner", "q", f.authority)).enabled).toBe(false);
  const restarted = fixture(f.stored());
  expect((await restarted.service.get("owner", "p", restarted.authority)).enabled).toBe(true);
  await expect(f.service.set("owner", "C:/arbitrary", true, f.authority)).rejects.toThrow(
    "HARNESS_EXPERIMENT_DENIED",
  );
});
test("denied callers touch neither storage nor project registry", async () => {
  const f = fixture();
  f.revoke();
  await expect(f.service.get("owner", "p", f.authority)).rejects.toThrow(
    "HARNESS_EXPERIMENT_DENIED",
  );
  await expect(f.service.set("owner", "p", true, f.authority)).rejects.toThrow(
    "HARNESS_EXPERIMENT_DENIED",
  );
  expect(f.read).not.toHaveBeenCalled();
  expect(f.write).not.toHaveBeenCalled();
  expect(f.getProject).not.toHaveBeenCalled();
});
test("revocation during load suppresses the snapshot", async () => {
  const f = fixture();
  const entered = deferred(),
    release = deferred();
  f.read.mockImplementationOnce(async () => {
    entered.resolve();
    await release.promise;
    return null;
  });
  const pending = f.service.get("owner", "p", f.authority);
  await entered.promise;
  f.revoke();
  release.resolve();
  await expect(pending).rejects.toThrow("HARNESS_EXPERIMENT_DENIED");
});
test("revocation during an enabling write restores the previous durable state", async () => {
  const f = fixture();
  await f.service.set("owner", "p", false, f.authority);
  const previous = f.stored();
  const write = f.write.getMockImplementation()!;
  f.write.mockImplementationOnce(async (next) => {
    await write(next);
    f.revoke();
  });
  await expect(f.service.set("owner", "p", true, f.authority)).rejects.toThrow(
    "HARNESS_EXPERIMENT_DENIED",
  );
  expect(f.stored()).toEqual(previous);
  const restarted = fixture(f.stored());
  expect((await restarted.service.get("owner", "p", restarted.authority)).enabled).toBe(false);
});
test("active receipts turn off interrupted runs on restart and expose bounded metadata only", async () => {
  const f = fixture();
  await f.service.set("owner", "p", true, f.authority);
  await f.service.bind("owner", "p", f.authority);
  const restarted = fixture(f.stored());
  const snapshot = await restarted.service.get("owner", "p", restarted.authority);
  expect(snapshot.enabled).toBe(false);
  expect(snapshot.lastReport?.outcome).toBe("interrupted");
});
test("project withdrawal during persistence also rolls back durable opt-in", async () => {
  const f = fixture();
  await f.service.set("owner", "p", false, f.authority);
  const previous = f.stored();
  const write = f.write.getMockImplementation()!;
  f.write.mockImplementationOnce(async (next) => {
    await write(next);
    f.archive();
  });
  await expect(f.service.set("owner", "p", true, f.authority)).rejects.toThrow(
    "HARNESS_EXPERIMENT_DENIED",
  );
  expect(f.stored()).toEqual(previous);
});
test("runtime reports project counters only and clean receipts retain consent after restart", async () => {
  const f = fixture();
  await f.service.set("owner", "p", true, f.authority);
  const binding = (await f.service.bind("owner", "p", f.authority))!;
  await binding.report(report);
  const snapshot = await f.service.get("owner", "p", f.authority);
  expect(snapshot.lastReport).toEqual({
    outcome: "candidate",
    proposals: 2,
    evaluations: 2,
    evidenceItems: 3,
    elapsedMs: 50,
  });
  expect(JSON.stringify(f.stored())).not.toContain("private");
  await expect(binding.report({ ...report, sourceCount: 129 })).rejects.toThrow();
  const restarted = fixture(f.stored());
  expect((await restarted.service.get("owner", "p", restarted.authority)).enabled).toBe(true);
});
test("opt-out aborts pending runtime work and old bindings never resurrect after re-opt-in", async () => {
  const f = fixture();
  await f.service.set("owner", "p", true, f.authority);
  const binding = (await f.service.bind("owner", "p", f.authority))!;
  await f.service.set("owner", "p", false, f.authority);
  expect(binding.signal.aborted).toBe(true);
  await expect(binding.assertCurrent()).rejects.toThrow("HARNESS_EXPERIMENT_DENIED");
  await f.service.set("owner", "p", true, f.authority);
  await expect(binding.report(report)).rejects.toThrow("HARNESS_EXPERIMENT_DENIED");
});
test("revocation during report persistence restores the preceding receipt", async () => {
  const f = fixture();
  await f.service.set("owner", "p", true, f.authority);
  const binding = (await f.service.bind("owner", "p", f.authority))!;
  const previous = f.stored();
  const write = f.write.getMockImplementation()!;
  f.write.mockImplementationOnce(async (next) => {
    await write(next);
    f.revoke();
  });
  await expect(binding.report(report)).rejects.toThrow("HARNESS_EXPERIMENT_DENIED");
  const expected = structuredClone(previous) as { entries: Array<{ active: number }> };
  for (const entry of expected.entries) entry.active = 0;
  expect(f.stored()).toEqual(expected);
});
test("manual terminal cleanup and disconnected sessions settle only their own active receipt without report access", async () => {
  const f = fixture();
  await f.service.set("owner", "p", true, f.authority);
  for (let attempt = 0; attempt < 20; attempt++) {
    const binding = (await f.service.bind("owner", "p", f.authority))!;
    await binding.finalize?.();
    await binding.finalize?.();
  }
  const signal = new AbortController();
  const binding = (await f.service.bind("owner", "p", f.authority, signal.signal))!;
  signal.abort();
  await f.service.get("owner", "p", f.authority); // Drains the known terminal cleanup.
  expect((f.stored() as { entries: Array<{ active: number }> }).entries[0]!.active).toBe(0);
  await expect(binding.report(report)).rejects.toThrow("HARNESS_EXPERIMENT_DENIED");
  const restarted = fixture(f.stored());
  expect((await restarted.service.get("owner", "p", restarted.authority)).enabled).toBe(true);
});
test("late finalization cannot decrement a newer post-opt-in generation", async () => {
  const f = fixture();
  await f.service.set("owner", "p", true, f.authority);
  const old = (await f.service.bind("owner", "p", f.authority))!;
  await f.service.set("owner", "p", false, f.authority);
  await f.service.set("owner", "p", true, f.authority);
  const current = (await f.service.bind("owner", "p", f.authority))!;
  await old.finalize?.();
  expect((f.stored() as { entries: Array<{ active: number }> }).entries[0]!.active).toBe(1);
  await current.finalize?.();
  expect((f.stored() as { entries: Array<{ active: number }> }).entries[0]!.active).toBe(0);
});
test("completed bindings also remain invalid after a consent generation changes", async () => {
  const f = fixture();
  await f.service.set("owner", "p", true, f.authority);
  const binding = (await f.service.bind("owner", "p", f.authority))!;
  await binding.report(report);
  await f.service.set("owner", "p", false, f.authority);
  await f.service.set("owner", "p", true, f.authority);
  await expect(binding.assertCurrent()).rejects.toThrow("HARNESS_EXPERIMENT_DENIED");
});
test.each(["archive", "remove", "revoke"] as const)(
  "current %s prevents every later dispatch/report",
  async (operation) => {
    const f = fixture();
    await f.service.set("owner", "p", true, f.authority);
    const binding = (await f.service.bind("owner", "p", f.authority))!;
    f[operation]();
    await expect(binding.assertCurrent()).rejects.toThrow("HARNESS_EXPERIMENT_DENIED");
    await expect(binding.report(report)).rejects.toThrow("HARNESS_EXPERIMENT_DENIED");
  },
);
test("session/principal/project revocation and disposal abort owned bindings", async () => {
  for (const operation of ["principal", "project", "session", "dispose"]) {
    const f = fixture();
    await f.service.set("owner", "p", true, f.authority);
    const session = new AbortController();
    const binding = (await f.service.bind("owner", "p", f.authority, session.signal))!;
    if (operation === "principal") f.service.revokePrincipal("owner");
    if (operation === "project") f.service.revokeProject("p");
    if (operation === "session") session.abort();
    if (operation === "dispose") f.service.dispose();
    expect(binding.signal.aborted).toBe(true);
    await expect(binding.assertCurrent()).rejects.toThrow("HARNESS_EXPERIMENT_DENIED");
  }
});

test("Harness² is a separate persisted selection and legacy responses retain the strict adaptive shape", async () => {
  const f = fixture();
  const selected = await f.service.setSelection("owner", "p", true, "harness2", f.authority);
  expect(selected).toMatchObject({
    version: 2,
    enabled: true,
    harness: "harness2",
    projectHarness: "harness2",
    projectOccupied: false,
  });
  expect(await f.service.get("owner", "p", f.authority)).toEqual({
    projectId: "p",
    version: 1,
    enabled: false,
    supportedRuntimes: ["amble-ai", "remote-model"],
    lastReport: null,
  });
  const restarted = fixture(f.stored());
  const binding = (await restarted.service.bind("owner", "p", restarted.authority))!;
  expect(binding.harness).toBe("harness2");
  await binding.finalize?.();
  const running = (await f.service.bind("owner", "p", f.authority))!;
  await expect(f.service.set("owner", "p", true, f.authority)).rejects.toThrow(
    "HARNESS_EXPERIMENT_CONFLICT",
  );
  expect(running.signal.aborted).toBe(false);
  await f.service.setSelection("owner", "p", true, "adaptive", f.authority);
  expect(running.signal.aborted).toBe(true);
  const adaptive = await f.service.get("owner", "p", f.authority);
  expect(adaptive).toMatchObject({ version: 1, enabled: true });
  expect(adaptive).not.toHaveProperty("harness");
  expect((await f.service.getSelection("owner", "p", f.authority)).harness).toBe("adaptive");
});

test("serialized project consent rejects competing connections without disclosing or stopping their harness", async () => {
  const f = fixture();
  const outcomes = await Promise.allSettled([
    f.service.setSelection("private-owner-a", "p", true, "harness2", f.authority),
    f.service.set("private-owner-b", "p", true, f.authority),
  ]);
  expect(outcomes[0].status).toBe("fulfilled");
  expect(outcomes[1]).toMatchObject({
    status: "rejected",
    reason: new Error("HARNESS_EXPERIMENT_CONFLICT"),
  });
  const binding = (await f.service.bind("private-owner-a", "p", f.authority))!;
  await expect(
    f.service.setSelection("private-owner-b", "p", true, "harness2", f.authority),
  ).rejects.toThrow("HARNESS_EXPERIMENT_CONFLICT");
  expect(binding.signal.aborted).toBe(false);
  const snapshot = await f.service.getSelection("private-owner-b", "p", f.authority);
  expect(snapshot).toMatchObject({
    enabled: false,
    projectHarness: "harness2",
    projectOccupied: true,
  });
  expect(JSON.stringify(snapshot)).not.toContain("private-owner");
  await f.service.setSelection("private-owner-b", "p", false, "adaptive", f.authority);
  expect(binding.signal.aborted).toBe(false);
  await f.service.setSelection("private-owner-a", "p", false, "harness2", f.authority);
  expect(binding.signal.aborted).toBe(true);
  await expect(f.service.set("private-owner-b", "p", true, f.authority)).resolves.toMatchObject({
    enabled: true,
  });
});

test("a project admits only one concurrent lease; overlap stays baseline and another project can run", async () => {
  const f = fixture();
  await f.service.setSelection("owner", "p", true, "harness2", f.authority);
  await f.service.set("owner", "q", true, f.authority);
  const [first, second] = await Promise.all([
    f.service.bind("owner", "p", f.authority),
    f.service.bind("owner", "p", f.authority),
  ]);
  expect(first?.harness).toBe("harness2");
  expect(second).toBeUndefined();
  expect(first!.signal.aborted).toBe(false);
  const otherProject = await f.service.bind("owner", "q", f.authority);
  expect(otherProject?.harness).toBe("adaptive");
  expect(await f.service.bind("other-owner", "p", f.authority)).toBeUndefined();
  await first!.finalize?.();
  const next = await f.service.bind("owner", "p", f.authority);
  expect(next?.harness).toBe("harness2");
  await next?.finalize?.();
  await otherProject?.finalize?.();
});

test("switching harness revokes the preceding generation and clears the unrelated report", async () => {
  const f = fixture();
  await f.service.set("owner", "p", true, f.authority);
  const previous = (await f.service.bind("owner", "p", f.authority))!;
  await previous.report(report);
  const active = (await f.service.bind("owner", "p", f.authority))!;
  const selected = await f.service.setSelection("owner", "p", true, "harness2", f.authority);
  expect(active.signal.aborted).toBe(true);
  expect(selected.lastReport).toBeNull();
  const next = (await f.service.bind("owner", "p", f.authority))!;
  await active.finalize?.();
  expect(await f.service.bind("owner", "p", f.authority)).toBeUndefined();
  await next.finalize?.();
});

test("legacy duplicate-project consents recover disabled instead of choosing a connection", async () => {
  const f = fixture();
  await f.service.set("owner", "p", true, f.authority);
  const state = f.stored() as { entries: Array<{ principalId: string; harness?: string }> };
  delete state.entries[0]!.harness;
  state.entries.push({ ...state.entries[0]!, principalId: "other-owner" });
  const restarted = fixture(state);
  for (const owner of ["owner", "other-owner"]) {
    expect(await restarted.service.getSelection(owner, "p", restarted.authority)).toMatchObject({
      enabled: false,
      harness: "adaptive",
      projectHarness: null,
      projectOccupied: false,
      lastReport: { outcome: "interrupted" },
    });
  }
});

test("project revocation during selection persistence rolls back both kind and durable consent", async () => {
  const f = fixture();
  await f.service.set("owner", "p", false, f.authority);
  const previous = f.stored();
  const write = f.write.getMockImplementation()!;
  f.write.mockImplementationOnce(async (next) => {
    await write(next);
    f.service.revokeProject("p");
  });
  await expect(f.service.setSelection("owner", "p", true, "harness2", f.authority)).rejects.toThrow(
    "HARNESS_EXPERIMENT_DENIED",
  );
  expect(f.stored()).toEqual(previous);
});

test.each(["principal", "archive", "remove"] as const)(
  "%s authority revocation releases idle project consent and preserves the saved choice",
  async (scope) => {
    const f = fixture();
    await f.service.setSelection("former-owner", "p", true, "harness2", f.authority);
    if (scope === "principal") f.service.revokePrincipal("former-owner");
    else {
      f[scope]();
      f.service.revokeProject("p");
    }
    // Draining shutdown also proves archive/remove cleanup is durable without
    // reading or re-enabling a project whose authority is currently denied.
    await f.service.dispose();
    const restarted = fixture(f.stored());
    expect(
      await restarted.service.getSelection("former-owner", "p", restarted.authority),
    ).toMatchObject({
      enabled: false,
      harness: "harness2",
      projectHarness: null,
    });
    await expect(
      restarted.service.set("owner", "p", true, restarted.authority),
    ).resolves.toMatchObject({
      enabled: true,
    });
    expect(
      await restarted.service.getSelection("former-owner", "p", restarted.authority),
    ).toMatchObject({ enabled: false, harness: "harness2" });
    expect(await restarted.service.bind("former-owner", "p", restarted.authority)).toBeUndefined();
  },
);

test("ordinary project updates abort the old snapshot while preserving idle consent and reports", async () => {
  const f = fixture();
  await f.service.setSelection("owner", "p", true, "harness2", f.authority);
  const old = (await f.service.bind("owner", "p", f.authority))!;
  await old.report(report);
  f.service.revokeProject("p");
  expect(await f.service.getSelection("owner", "p", f.authority)).toMatchObject({
    enabled: true,
    harness: "harness2",
    lastReport: { outcome: "candidate" },
  });
  const next = await f.service.bind("owner", "p", f.authority);
  expect(next?.harness).toBe("harness2");
  await next?.finalize?.();
});

test("revoked principal frees the live project slot without waiting for a restart", async () => {
  const f = fixture();
  await f.service.setSelection("former-owner", "p", true, "harness2", f.authority);
  f.service.revokePrincipal("former-owner");
  await expect(f.service.set("owner", "p", true, f.authority)).resolves.toMatchObject({
    enabled: true,
  });
  expect(await f.service.bind("former-owner", "p", f.authority)).toBeUndefined();
});

test("legacy opt-out preserves a saved Harness² selection while revoking its lifetime", async () => {
  const f = fixture();
  await f.service.setSelection("owner", "p", true, "harness2", f.authority);
  const binding = (await f.service.bind("owner", "p", f.authority))!;
  expect(await f.service.set("owner", "p", false, f.authority)).toMatchObject({
    enabled: false,
    version: 1,
  });
  expect(binding.signal.aborted).toBe(true);
  expect(await f.service.getSelection("owner", "p", f.authority)).toMatchObject({
    enabled: false,
    harness: "harness2",
  });
});

test.each(["adaptive", "harness2"] as const)(
  "legacy opt-out returns the same filtered v1 report as get while retaining the saved %s report",
  async (harness) => {
    const f = fixture();
    await f.service.setSelection("owner", "p", true, harness, f.authority);
    const binding = (await f.service.bind("owner", "p", f.authority))!;
    await binding.report(report);
    const savedReport = {
      outcome: "candidate",
      proposals: 2,
      evaluations: 2,
      evidenceItems: 3,
      elapsedMs: 50,
    };
    expect((await f.service.getSelection("owner", "p", f.authority)).lastReport).toEqual(
      savedReport,
    );
    const get = vi.spyOn(f.service, "get");
    const immediate = await f.service.set("owner", "p", false, f.authority);
    // A second async read would create another authorization/serialization window.
    expect(get).not.toHaveBeenCalled();
    const expectedV1 = {
      projectId: "p",
      version: 1,
      enabled: false,
      supportedRuntimes: ["amble-ai", "remote-model"],
      lastReport: harness === "adaptive" ? savedReport : null,
    };
    expect(HarnessExperimentSnapshotSchema.parse(immediate)).toEqual(expectedV1);
    const later = await f.service.get("owner", "p", f.authority);
    expect(HarnessExperimentSnapshotSchema.parse(later)).toEqual(immediate);
    const expectedV2 = {
      ...expectedV1,
      version: 2,
      harness,
      projectHarness: null,
      projectOccupied: false,
      lastReport: savedReport,
    };
    expect(await f.service.getSelection("owner", "p", f.authority)).toEqual(expectedV2);
    const restarted = fixture(f.stored());
    expect(await restarted.service.getSelection("owner", "p", restarted.authority)).toEqual(
      expectedV2,
    );
  },
);
