import { describe, expect, it, vi } from "vitest";
import type { ProjectReviewSourceAccess } from "../../review/project-review/index.js";
import {
  createRunEvidenceAdmission,
  type RunEvidenceAdmissionInput,
  type RunEvidenceAdmissionAccess,
  type RunEvidenceAdmissionLookup,
  RunEvidenceAdmissionError,
} from "./index.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture() {
  let current = true,
    allowed = true,
    sourceCurrent = true;
  const settled = deferred<void>();
  const input: RunEvidenceAdmissionInput = {
    agentId: "agent",
    workspaceId: "workspace",
    cwd: process.cwd(),
    provider: "codex",
    session: {},
    runToken: "native-run",
    clientMessageId: "request",
    taskMode: null,
    settled: settled.promise,
    assertCurrent() {
      if (!current) throw new Error("ORIGINAL_RUN_DENIED");
    },
  };
  const access: RunEvidenceAdmissionAccess = {
    computerId: "computer",
    projectId: "project",
    workspaceId: "workspace",
    agentId: "agent",
    root: process.cwd(),
    current: () => current,
    authorize: vi.fn(async () => allowed),
    writeCurrent: () => false,
    sourceCurrent: () => sourceCurrent,
  };
  const readSource = vi.fn(async (_access: ProjectReviewSourceAccess, _signal?: AbortSignal) => ({
    revision: "input-source",
    policyRevision: "input-policy",
  }));
  const resolve = vi.fn(async () => access);
  const owner = createRunEvidenceAdmission({ resolve, readSource });
  const query: RunEvidenceAdmissionLookup = {
    scope: {
      computerId: "computer",
      projectId: "project",
      workspaceId: "workspace",
      agentId: "agent",
      runId: "request",
    },
    root: process.cwd(),
    provider: "codex",
    session: input.session,
    nativeRunToken: input.runToken,
    nativeTurnId: "actual-native-turn",
    clientMessageId: "request",
  };
  return {
    owner,
    input,
    access,
    query,
    readSource,
    resolve,
    settled,
    revoke: () => {
      current = false;
    },
    deny: () => {
      allowed = false;
    },
    edit: () => {
      sourceCurrent = false;
    },
  };
}
describe("native source admission receipts", () => {
  it("creates no receipt until actual native acceptance, then requires exact token, turn, placement and session", async () => {
    const f = fixture(),
      lease = await f.owner.prepare(f.input);
    expect(f.owner.lookup(f.query)).toBeNull();
    lease!.assertCurrent();
    lease!.accept("actual-native-turn");
    expect(f.owner.lookup(f.query)).toEqual({
      revision: "input-source",
      policyRevision: "input-policy",
    });
    for (const query of [
      { ...f.query, nativeRunToken: "unrelated" },
      { ...f.query, nativeTurnId: "same-time-other-turn" },
      { ...f.query, session: {} },
      { ...f.query, clientMessageId: "other-request" },
      { ...f.query, scope: { ...f.query.scope, projectId: "other-project" } },
    ])
      expect(f.owner.lookup(query)).toBeNull();
    const copy = f.owner.lookup(f.query)!;
    copy.revision = "mutated";
    expect(f.owner.lookup(f.query)?.revision).toBe("input-source");
    f.owner.dispose();
  });
  it("keeps failed source capture unknown while allowing normal native admission", async () => {
    const f = fixture();
    f.readSource.mockRejectedValue(new Error("private source failure"));
    const lease = await f.owner.prepare(f.input);
    lease!.assertCurrent();
    lease!.accept("actual-native-turn");
    expect(f.owner.lookup(f.query)).toEqual({ revision: null, policyRevision: null });
    f.owner.dispose();
  });
  it("does not turn a later current source into historical input evidence", async () => {
    const f = fixture(),
      lease = await f.owner.prepare(f.input);
    f.edit();
    lease!.assertCurrent();
    lease!.accept("actual-native-turn");
    expect(f.owner.lookup(f.query)).toEqual({ revision: null, policyRevision: null });
    f.owner.dispose();
  });
  it("does not reuse an original placement receipt after the placement owner retires it", async () => {
    const f = fixture(),
      lease = await f.owner.prepare(f.input);
    lease!.accept("actual-native-turn");
    expect(f.owner.lookup(f.query)).not.toBeNull();
    // All public strings and the provider session can remain equal after an ABA registration change.
    f.access.current = () => false;
    expect(f.owner.lookup({ ...f.query, scope: { ...f.query.scope } })).toBeNull();
    f.owner.dispose();
  });
  it("resolves an exact accepted turn after settlement and rejects ambiguous or absent native bindings", async () => {
    const f = fixture();
    const lease = await f.owner.prepare(f.input);
    lease!.accept("actual-native-turn");
    const { nativeRunToken: _nativeRunToken, ...query } = f.query;
    f.settled.resolve();
    expect(f.owner.readBinding(query)).toEqual({
      nativeRunToken: "native-run",
      nativeTurnId: "actual-native-turn",
      clientMessageId: "request",
    });
    expect(f.owner.readBinding({ ...query, nativeTurnId: "absent" })).toBeNull();
    const duplicate = await f.owner.prepare({ ...f.input, runToken: "different-native-run" });
    duplicate!.accept("actual-native-turn");
    expect(f.owner.readBinding(query)).toBeNull();
    f.owner.dispose();
  });
  it("denies a revoked grant before source access and preserves original current-run refusal", async () => {
    const f = fixture();
    f.deny();
    await expect(f.owner.prepare(f.input)).rejects.toThrow("RUN_EVIDENCE_ADMISSION_DENIED");
    expect(f.readSource).not.toHaveBeenCalled();
    f.revoke();
    await expect(f.owner.prepare(f.input)).rejects.toThrow("ORIGINAL_RUN_DENIED");
    f.owner.dispose();
  });
  it("rejects a root/workspace replacement supplied by the resolver", async () => {
    const f = fixture();
    f.resolve.mockResolvedValue({ ...f.access, workspaceId: "replacement" });
    await expect(f.owner.prepare(f.input)).rejects.toThrow("RUN_EVIDENCE_ADMISSION_SCOPE_CHANGED");
    expect(f.readSource).not.toHaveBeenCalled();
    f.owner.dispose();
  });
  it("rechecks authority after a slow scan and never stores rejected or late accepted work", async () => {
    const f = fixture(),
      gate = deferred<{ revision: string; policyRevision: string }>();
    f.readSource.mockReturnValue(gate.promise);
    const pending = f.owner.prepare(f.input);
    await vi.waitFor(() => expect(f.readSource).toHaveBeenCalledOnce());
    f.revoke();
    gate.resolve({ revision: "old", policyRevision: "old" });
    await expect(pending).rejects.toThrow("ORIGINAL_RUN_DENIED");
    expect(f.owner.lookup(f.query)).toBeNull();
    f.owner.dispose();
    const g = fixture(),
      lease = await g.owner.prepare(g.input);
    lease!.reject();
    lease!.accept("actual-native-turn");
    expect(g.owner.lookup(g.query)).toBeNull();
    g.owner.dispose();
  });
  it("keeps capture discovery unavailable without hiding an explicit authorization refusal", async () => {
    const f = fixture();
    f.resolve.mockRejectedValueOnce(new Error("catalog unavailable"));
    await expect(f.owner.prepare(f.input)).resolves.toBeNull();
    f.resolve.mockRejectedValueOnce(new RunEvidenceAdmissionError("RUN_EVIDENCE_ADMISSION_DENIED"));
    await expect(f.owner.prepare(f.input)).rejects.toThrow("RUN_EVIDENCE_ADMISSION_DENIED");
    f.owner.dispose();
  });
  it("disposes only its own scan and keeps later admission evidence unavailable", async () => {
    const f = fixture(),
      gate = deferred<{ revision: string; policyRevision: string }>();
    f.readSource.mockImplementation(async (_access, signal) => {
      expect(signal?.aborted).toBe(false);
      await gate.promise;
      expect(signal?.aborted).toBe(true);
      return { revision: "old", policyRevision: "old" };
    });
    const pending = f.owner.prepare(f.input);
    await vi.waitFor(() => expect(f.readSource).toHaveBeenCalledOnce());
    f.owner.dispose();
    gate.resolve({ revision: "old", policyRevision: "old" });
    await expect(pending).rejects.toThrow("RUN_EVIDENCE_ADMISSION_DENIED");
    await expect(f.owner.prepare(f.input)).resolves.toBeNull();
    expect(f.owner.lookup(f.query)).toBeNull();
  });
});
