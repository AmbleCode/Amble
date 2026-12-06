import { describe, expect, it, vi } from "vitest";
import { createVerificationRunJournal, VERIFICATION_RUNS_STORAGE_KEY } from "./persistence";
import {
  boundVerificationRuns,
  MAX_RUNS,
  MAX_RUNS_PER_SCOPE,
  MAX_STORAGE_CHARS,
  sanitizeVerificationRun,
} from "./model";
import { verificationFixture, verificationScope } from "./fixtures";

function storage(initial: string | null = null) {
  let raw = initial;
  return {
    getItem: vi.fn(() => raw),
    setItem: vi.fn((_key: string, value: string) => {
      raw = value;
    }),
    removeItem: vi.fn(),
    raw: () => raw,
  };
}
describe("device-local verification journal", () => {
  it("restores multiple historical outcomes, but strips current-content authority and source bytes", async () => {
    const disk = storage();
    const journal = createVerificationRunJournal(disk);
    const row = verificationFixture();
    await journal.save({
      ...row,
      current: row.result!.after,
      checkedAt: row.savedAt,
      freshness: "current",
      token: "secret",
    } as typeof row);
    await journal.save(verificationFixture(2));
    const restored = await createVerificationRunJournal(disk).read(verificationScope);
    expect(restored).toHaveLength(2);
    expect(restored[0]!.result?.status).toBe("failed");
    for (const field of ["current", "checkedAt", "freshness", "secret"])
      expect(disk.raw()).not.toContain(`"${field}"`);
    expect(await journal.read({ ...verificationScope, projectId: "other-project" })).toEqual([]);
    expect(await journal.read({ ...verificationScope, serverId: "other-host" })).toEqual([]);
    expect(await journal.read({ ...verificationScope, workspaceId: "other-workspace" })).toEqual(
      [],
    );
  });
  it("rejects mismatched runs and traversal receipts, invalid outcomes and excess reporter metadata", async () => {
    const row = verificationFixture();
    expect(
      sanitizeVerificationRun({ ...row, run: { ...row.run, path: "../../private.json" } }),
    ).toBeNull();
    expect(
      sanitizeVerificationRun({ ...row, result: { ...row.result, runId: "f".repeat(32) } }),
    ).toBeNull();
    expect(
      sanitizeVerificationRun({ ...row, result: { ...row.result, status: "passed", exitCode: 7 } }),
    ).toBeNull();
    expect(
      sanitizeVerificationRun({ ...row, result: { ...row.result, extra: "x".repeat(17000) } }),
    ).toBeNull();
    const disk = storage("not-json");
    await expect(createVerificationRunJournal(disk).read(verificationScope)).rejects.toThrow(
      "VERIFICATION_RUNS_STORAGE_UNAVAILABLE",
    );
    await expect(
      createVerificationRunJournal(storage("x".repeat(MAX_STORAGE_CHARS + 1))).read(
        verificationScope,
      ),
    ).rejects.toThrow("VERIFICATION_RUNS_STORAGE_UNAVAILABLE");
  });
  it("bounds each scope, the complete journal and serialized size without touching processes or files", () => {
    const rows = Array.from({ length: MAX_RUNS + 20 }, (_, i) => verificationFixture(i + 1));
    expect(boundVerificationRuns(rows)).toHaveLength(MAX_RUNS_PER_SCOPE);
    const manyScopes = rows.map((row, index) =>
      Object.assign({}, row, {
        scope: Object.assign({}, row.scope, { workspaceId: `workspace-${index}` }),
      }),
    );
    const bounded = boundVerificationRuns(manyScopes);
    expect(bounded).toHaveLength(MAX_RUNS);
    expect(JSON.stringify({ version: 1, entries: bounded }).length).toBeLessThanOrEqual(
      MAX_STORAGE_CHARS,
    );
  });
  it("does not let delayed launch metadata or running observations erase a completed outcome", async () => {
    const journal = createVerificationRunJournal(storage());
    const row = verificationFixture();
    await journal.save(row);
    await journal.save({ ...row, result: null, savedAt: "2026-10-16T14:00:00Z" });
    await journal.save({
      ...row,
      result: { ...row.result!, status: "running", finishedAt: null, exitCode: null },
    });
    expect((await journal.read(row.scope))[0]!.result).toMatchObject({
      status: "failed",
      finishedAt: row.result!.finishedAt,
    });
    expect((await journal.read(row.scope))[0]!.savedAt).toBe(row.savedAt);
  });
  it("acknowledges only durable saves, fences queued stale writes and keeps Forget after reopening", async () => {
    const disk = storage();
    const journal = createVerificationRunJournal(disk);
    const row = verificationFixture();
    disk.setItem.mockImplementationOnce(() => {
      throw new Error("disk unavailable");
    });
    expect(await journal.save(row)).toBe(false);
    expect(await journal.read(row.scope)).toEqual([]);
    expect(await journal.save(row, () => false)).toBe(false);
    expect(await journal.save(row)).toBe(true);
    expect(await journal.forget(row.scope, row.run.runId)).toBe(true);
    const restored = createVerificationRunJournal(disk);
    expect(await restored.isForgotten(row.scope, row.run.runId)).toBe(true);
    await restored.save(row);
    expect(await restored.read(row.scope)).toEqual([]);
    expect(disk.setItem).toHaveBeenCalledWith(VERIFICATION_RUNS_STORAGE_KEY, expect.any(String));
  });
  it("does not overwrite prior runs after a transient hydration failure and retries before the next mutation", async () => {
    const prior = JSON.stringify({
      version: 1,
      entries: [verificationFixture(1), verificationFixture(2)],
      forgotten: [],
    });
    let raw = prior;
    const disk = {
      getItem: vi.fn(async () => raw),
      setItem: vi.fn(async (_key: string, value: string) => {
        raw = value;
      }),
      removeItem: vi.fn(),
    };
    disk.getItem.mockRejectedValueOnce(new Error("temporary storage failure"));
    const journal = createVerificationRunJournal(disk);
    expect(await journal.save(verificationFixture(3))).toBe(false);
    expect(disk.setItem).not.toHaveBeenCalled();
    expect(disk.removeItem).not.toHaveBeenCalled();
    expect(raw).toBe(prior);
    expect((await journal.read(verificationScope)).map((row) => row.run.runId)).toEqual([
      verificationFixture(2).run.runId,
      verificationFixture(1).run.runId,
    ]);
    expect(await journal.save(verificationFixture(3))).toBe(true);
    expect(await journal.read(verificationScope)).toHaveLength(3);
    expect(disk.getItem).toHaveBeenCalledTimes(2);
  });
  it.each([
    "",
    "not-json",
    '{"version":2,"entries":[]}',
    '{"version":1,"entries":[null]}',
    "x".repeat(MAX_STORAGE_CHARS + 1),
  ])(
    "keeps malformed hydration bytes unavailable and never admits Save or Forget as an empty store (%#)",
    async (prior) => {
      const disk = storage(prior),
        journal = createVerificationRunJournal(disk);
      await expect(journal.read(verificationScope)).rejects.toThrow(
        "VERIFICATION_RUNS_STORAGE_UNAVAILABLE",
      );
      expect(await journal.save(verificationFixture(3))).toBe(false);
      expect(await journal.forget(verificationScope)).toBe(false);
      expect(disk.setItem).not.toHaveBeenCalled();
      expect(disk.removeItem).not.toHaveBeenCalled();
      expect(disk.raw()).toBe(prior);
    },
  );
  it("a reference-only mutation preserves the outcome current at its serialized write", async () => {
    const journal = createVerificationRunJournal(storage()),
      row = verificationFixture(1);
    await journal.save(row);
    await journal.saveReferences({ ...row, result: null, conversationId: "linked-agent" });
    expect((await journal.read(row.scope))[0]).toMatchObject({
      conversationId: "linked-agent",
      result: { status: "failed", finishedAt: row.result!.finishedAt },
    });
  });
});
