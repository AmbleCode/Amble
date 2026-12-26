import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentPermissionRequest } from "../../../server/agent/agent-sdk-types.js";
import {
  analyzeApprovalReceipts,
  createApprovalReceiptStore,
  createApprovalSuggestionReview,
  createApprovalSuggestions,
} from "./index.js";
import { digest, eligibleCommand } from "./analyzer.js";
import { retainReceipts } from "./store.js";
import {
  MAX_RECEIPTS,
  MAX_PROJECT_RECEIPTS,
  PROPOSAL_TTL_MS,
  RECEIPT_TTL_MS,
  type ApprovalOwnerAccess,
  type DecisionReceipt,
  type ReceiptStore,
} from "./contracts.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const NOW = 1_800_000_000_000;
function request(command = "git status", id = "pending"): AgentPermissionRequest {
  return { id, provider: "claude", name: "Bash", kind: "tool", input: { command } };
}
function receipt(source: string, overrides: Partial<DecisionReceipt> = {}): DecisionReceipt {
  return {
    id: digest(source),
    projectKey: digest("project"),
    sourceKey: digest(source),
    nativeSourceKey: digest(source),
    at: NOW - 1000,
    actor: "owner",
    independentSource: true,
    behavior: "allow",
    provider: "claude",
    tool: "Bash",
    command: "git status",
    ...overrides,
  };
}
function memoryStore(initial: DecisionReceipt[] = []) {
  let rows = initial;
  const store: ReceiptStore = {
    async transact(update) {
      const result = update(rows);
      rows = result.receipts;
      return result.result;
    },
  };
  return { store, rows: () => rows };
}
function fixture() {
  let clock = NOW;
  let authorized = true;
  let live = true;
  const storage = memoryStore([receipt("a"), receipt("b"), receipt("c")]);
  const suggestions = createApprovalSuggestions({ store: storage.store, now: () => clock });
  const access: ApprovalOwnerAccess = {
    projectId: "project",
    current: () => authorized,
    authorize: async () => authorized,
  };
  const target = { projectId: "project", request: request(), current: () => live };
  const respond = vi.fn(
    async (_agent: string, _request: string, _response: unknown, assertCurrent: () => void) => {
      assertCurrent();
    },
  );
  const pending = vi.fn(async () => (live ? target : null));
  const reviewer = createApprovalSuggestionReview({
    suggestions,
    access,
    pending,
    respond,
    now: () => clock,
  });
  const prepare = async () => {
    const [proposal] = await reviewer.list();
    return reviewer.review({ proposalId: proposal.id, agentId: "agent", requestId: "pending" });
  };
  return {
    storage,
    suggestions,
    access,
    reviewer,
    target,
    pending,
    respond,
    prepare,
    setAuthorized: (value: boolean) => {
      authorized = value;
    },
    setLive: (value: boolean) => {
      live = value;
    },
    setClock: (value: number) => {
      clock = value;
    },
  };
}

describe("approval receipt analyzer", () => {
  it("proposes only the observed exact tool/command with three independent sources", () => {
    expect(
      analyzeApprovalReceipts([receipt("a"), receipt("b"), receipt("c")], digest("project"), NOW),
    ).toEqual([
      {
        id: expect.stringMatching(/^[a-f0-9]{64}$/),
        provider: "claude",
        tool: "Bash",
        normalizedCommandPrefix: "git status",
        independentApprovals: 3,
        expiresAt: NOW - 1000 + PROPOSAL_TTL_MS,
      },
    ]);
  });

  it("does not count repeated approvals from one source", () => {
    expect(
      analyzeApprovalReceipts(
        Array.from({ length: 30 }, (_, index) =>
          receipt(String(index), { sourceKey: digest("same-conversation") }),
        ),
        digest("project"),
        NOW,
      ),
    ).toEqual([]);
  });

  it("does not count duplicated receipt identities as independent sources", () => {
    expect(
      analyzeApprovalReceipts(
        [receipt("a"), receipt("b", { id: digest("a") }), receipt("c")],
        digest("project"),
        NOW,
      ),
    ).toEqual([]);
  });

  it("does not count reimports of a single native conversation", () => {
    expect(
      analyzeApprovalReceipts(
        [receipt("a"), receipt("b", { nativeSourceKey: digest("a") }), receipt("c")],
        digest("project"),
        NOW,
      ),
    ).toEqual([]);
  });

  it.each([
    { actor: "agent" as const },
    { actor: "unknown" as const },
    { independentSource: false },
  ])("excludes poisoned or delegated evidence %j", (override) => {
    expect(
      analyzeApprovalReceipts(
        [receipt("a"), receipt("b"), receipt("c", override)],
        digest("project"),
        NOW,
      ),
    ).toEqual([]);
  });

  it("suppresses a candidate with any retained denial", () => {
    expect(
      analyzeApprovalReceipts(
        [
          receipt("a"),
          receipt("b"),
          receipt("c"),
          receipt("denied", { behavior: "deny", actor: "agent" }),
        ],
        digest("project"),
        NOW,
      ),
    ).toEqual([]);
  });

  it.each([
    { projectKey: digest("other-project") },
    { at: NOW - RECEIPT_TTL_MS },
    { at: NOW + 1 },
    { provider: "other" as const },
    { tool: "redacted" as const },
  ])("does not mix scope, invalid time or provider evidence %j", (override) => {
    expect(
      analyzeApprovalReceipts(
        [receipt("a"), receipt("b"), receipt("c", override)],
        digest("project"),
        NOW,
      ),
    ).toEqual([]);
  });

  it("expires proposals even when receipts remain within retention", () => {
    expect(
      analyzeApprovalReceipts(
        [receipt("a"), receipt("b"), receipt("c")],
        digest("project"),
        NOW + PROPOSAL_TTL_MS,
      ),
    ).toEqual([]);
  });

  it.each([
    "rm -rf /",
    "git reset --hard",
    "git clean -fd",
    "git push",
    "git config core.pager cat",
    "git -c core.pager=evil status",
    "git status && rm secret",
    "git status; echo token",
    "git status\nwhoami",
    "git status $(evil)",
    "git diff *",
    "git diff ../private",
    "git diff --output=/tmp/private",
    "TOKEN=secret git status",
    "C:\\secret\\git status",
    "git status > private",
    "git log --format=%s",
    "git branch --delete main",
  ])("redacts and excludes unsafe or unsupported command %s", (command) => {
    expect(eligibleCommand(request(command))).toBeNull();
  });

  it("normalizes only spaces/tabs and excludes other tools, kinds, and input overrides", () => {
    expect(eligibleCommand(request(" git\t status  --short "))).toBe("git status --short");
    expect(eligibleCommand({ ...request(), name: "Shell" })).toBeNull();
    expect(eligibleCommand({ ...request(), kind: "plan" })).toBeNull();
    expect(
      eligibleCommand({ ...request(), input: { command: "git status", env: { TOKEN: "secret" } } }),
    ).toBeNull();
  });
});

describe("host receipts", () => {
  const directories: string[] = [];
  afterEach(async () => {
    await Promise.all(directories.splice(0).map((directory) => removeTempDir(directory)));
  });

  it("persists only bounded redacted metadata and survives reopening", async () => {
    const directory = await createTempDir("amble-approvals-", { cleanup: "manual" });
    directories.push(directory);
    const suggestions = createApprovalSuggestions({
      store: createApprovalReceiptStore(directory),
      now: () => NOW,
    });
    await suggestions.record({
      projectId: "C:\\private\\project",
      sourceId: "/private/conversation",
      independentSource: true,
      authority: { kind: "owner", current: () => true },
      request: {
        ...request("curl https://secret.example --token=private-value"),
        description: "password=private-value C:\\sensitive\\file",
        suggestions: [{ secret: "private-value" }],
      },
      response: { behavior: "allow" },
    });
    const bytes = await readFile(path.join(directory, "decisions.json"), "utf8");
    expect(bytes).not.toMatch(/private|sensitive|password|curl|secret|conversation/);
    expect(JSON.parse(bytes)).toMatchObject([
      { command: null, actor: "owner", projectKey: digest("C:\\private\\project") },
    ]);
    const reopened = createApprovalReceiptStore(directory);
    expect(await reopened.transact((rows) => ({ receipts: rows, result: rows.length }))).toBe(1);
    expect(await readdir(directory)).toEqual(["decisions.json"]);
  });

  it("serializes concurrent writes without dropping receipts", async () => {
    const directory = await createTempDir("amble-approvals-", { cleanup: "manual" });
    directories.push(directory);
    const suggestions = createApprovalSuggestions({
      store: createApprovalReceiptStore(directory),
      now: () => NOW,
    });
    await Promise.all(
      ["a", "b", "c"].map((sourceId) =>
        suggestions.record({
          projectId: "project",
          sourceId,
          independentSource: true,
          authority: { kind: "owner", current: () => true },
          request: request(),
          response: { behavior: "allow" },
        }),
      ),
    );
    expect(await suggestions.list(fixture().access)).toHaveLength(1);
  });

  it("fails closed on malformed or oversized history with sanitized diagnostics", async () => {
    const directory = await createTempDir("amble-approvals-", { cleanup: "manual" });
    directories.push(directory);
    const store = createApprovalReceiptStore(directory);
    for (const content of [
      "{private-password",
      "x".repeat(2 * 1024 * 1024 + 1),
      JSON.stringify([{ ...receipt("a"), injectedRule: "Bash(*)" }]),
    ]) {
      await writeFile(path.join(directory, "decisions.json"), content);
      await expect(store.transact((rows) => ({ receipts: rows, result: rows }))).rejects.toThrow(
        "APPROVAL_SUGGESTIONS_UNAVAILABLE",
      );
    }
  });

  it("caps project/global retention, removes old/future entries and deduplicates", () => {
    const input = Array.from({ length: 3000 }, (_, i) =>
      receipt(String(i), { projectKey: digest(`p${i % 15}`) }),
    );
    const retained = retainReceipts(
      [
        ...input,
        ...input,
        receipt("expired", { at: NOW - RECEIPT_TTL_MS }),
        receipt("future", { at: NOW + 1 }),
      ],
      NOW,
    );
    expect(retained).toHaveLength(MAX_RECEIPTS);
    expect(new Set(retained.map((entry) => entry.id)).size).toBe(MAX_RECEIPTS);
    const projectCounts = new Map<string, number>();
    for (const entry of retained)
      projectCounts.set(entry.projectKey, (projectCounts.get(entry.projectKey) ?? 0) + 1);
    expect(Math.max(...projectCounts.values())).toBeLessThanOrEqual(MAX_PROJECT_RECEIPTS);
    expect(
      retained.some((entry) => entry.id === digest("expired") || entry.id === digest("future")),
    ).toBe(false);
    expect(
      retainReceipts(
        Array.from({ length: 350 }, (_, i) => receipt(String(i))),
        NOW,
      ),
    ).toHaveLength(MAX_PROJECT_RECEIPTS);
  });

  it("does not renew a replayed receipt or treat edited/agent decisions as owner evidence", async () => {
    let clock = NOW;
    const storage = memoryStore();
    const suggestions = createApprovalSuggestions({ store: storage.store, now: () => clock });
    const base = {
      projectId: "project",
      sourceId: "source",
      independentSource: true,
      request: request(),
      response: { behavior: "allow" as const },
      authority: { kind: "agent" as const },
    };
    await suggestions.record(base);
    clock++;
    await suggestions.record({ ...base, authority: { kind: "owner", current: () => true } });
    expect(storage.rows()).toMatchObject([{ at: NOW, actor: "agent" }]);
    await suggestions.record({
      ...base,
      sourceId: "edited",
      response: { behavior: "allow", updatedInput: { command: "git status" } },
    });
    expect(storage.rows().find((row) => row.sourceKey === digest("edited"))?.command).toBeNull();
    await suggestions.record({
      ...base,
      sourceId: "revoked",
      authority: { kind: "owner", current: () => false },
    });
    expect(storage.rows().find((row) => row.sourceKey === digest("revoked"))?.actor).toBe(
      "unknown",
    );
  });
});

describe("owner review", () => {
  it("is inert through review and sends one exact project rule through the existing owner", async () => {
    const f = fixture();
    const prepared = await f.prepare();
    expect(f.respond).not.toHaveBeenCalled();
    expect(await f.reviewer.decide({ reviewId: prepared.reviewId, decision: "approve" })).toEqual({
      status: "submitted",
    });
    expect(f.respond).toHaveBeenCalledExactlyOnceWith(
      "agent",
      "pending",
      {
        behavior: "allow",
        updatedPermissions: [
          {
            type: "addRules",
            rules: [{ toolName: "Bash", ruleContent: "git status" }],
            behavior: "allow",
            destination: "projectSettings",
          },
        ],
      },
      expect.any(Function),
    );
    await expect(
      f.reviewer.decide({ reviewId: prepared.reviewId, decision: "approve" }),
    ).rejects.toThrow("APPROVAL_SUGGESTIONS_STALE");
  });

  it("rejects without changing the pending permission or granting a rule", async () => {
    const f = fixture();
    const prepared = await f.prepare();
    expect(await f.reviewer.decide({ reviewId: prepared.reviewId, decision: "reject" })).toEqual({
      status: "rejected",
    });
    expect(f.respond).not.toHaveBeenCalled();
  });

  it("denies absent owner authority before reads and rechecks revocation", async () => {
    const f = fixture();
    f.setAuthorized(false);
    await expect(f.reviewer.list()).rejects.toThrow("APPROVAL_SUGGESTIONS_DENIED");
    expect(f.pending).not.toHaveBeenCalled();
    f.setAuthorized(true);
    const prepared = await f.prepare();
    f.setAuthorized(false);
    await expect(
      f.reviewer.decide({ reviewId: prepared.reviewId, decision: "approve" }),
    ).rejects.toThrow("APPROVAL_SUGGESTIONS_DENIED");
    expect(f.respond).not.toHaveBeenCalled();
  });

  it.each(["project", "command", "consumed", "expired", "disposed", "denial"])(
    "rejects stale or changed review: %s",
    async (change) => {
      const f = fixture();
      const prepared = await f.prepare();
      if (change === "project") f.target.projectId = "other";
      if (change === "command") f.target.request.input = { command: "git diff" };
      if (change === "consumed") f.setLive(false);
      if (change === "expired") f.setClock(NOW + 5 * 60 * 1000);
      if (change === "disposed") f.reviewer.dispose();
      if (change === "denial")
        await f.suggestions.record({
          projectId: "project",
          sourceId: "denier",
          independentSource: true,
          request: request(),
          response: { behavior: "deny" },
        });
      await expect(
        f.reviewer.decide({ reviewId: prepared.reviewId, decision: "approve" }),
      ).rejects.toThrow(
        change === "disposed" ? "APPROVAL_SUGGESTIONS_DENIED" : "APPROVAL_SUGGESTIONS_STALE",
      );
      expect(f.respond).not.toHaveBeenCalled();
    },
  );

  it("rejects request mutation in the final submit callback", async () => {
    const f = fixture();
    const prepared = await f.prepare();
    f.respond.mockImplementationOnce(async (_agent, _request, _response, check) => {
      f.target.request.input = { command: "git push" };
      check();
    });
    await expect(
      f.reviewer.decide({ reviewId: prepared.reviewId, decision: "approve" }),
    ).rejects.toThrow("APPROVAL_SUGGESTIONS_STALE");
  });

  it("rejects a review that expires during asynchronous submission checks", async () => {
    const f = fixture();
    const prepared = await f.prepare();
    f.respond.mockImplementationOnce(async (_agent, _request, _response, check) => {
      f.setClock(prepared.expiresAt);
      check();
    });
    await expect(
      f.reviewer.decide({ reviewId: prepared.reviewId, decision: "approve" }),
    ).rejects.toThrow("APPROVAL_SUGGESTIONS_STALE");
  });

  it("does not replay an uncertain provider outcome", async () => {
    const f = fixture();
    const prepared = await f.prepare();
    f.respond.mockRejectedValueOnce(new Error("provider unavailable"));
    await expect(
      f.reviewer.decide({ reviewId: prepared.reviewId, decision: "approve" }),
    ).rejects.toThrow("APPROVAL_SUGGESTIONS_UNAVAILABLE");
    await expect(
      f.reviewer.decide({ reviewId: prepared.reviewId, decision: "approve" }),
    ).rejects.toThrow("APPROVAL_SUGGESTIONS_STALE");
    expect(f.respond).toHaveBeenCalledTimes(1);
  });

  it("does not let a different owner session consume a review token", async () => {
    const first = fixture(),
      second = fixture();
    const prepared = await first.prepare();
    await expect(
      second.reviewer.decide({ reviewId: prepared.reviewId, decision: "approve" }),
    ).rejects.toThrow("APPROVAL_SUGGESTIONS_STALE");
    expect(second.respond).not.toHaveBeenCalled();
  });

  it("bounds concurrent owner review preparation", async () => {
    const f = fixture();
    const [proposal] = await f.reviewer.list();
    const attempts = await Promise.allSettled(
      Array.from({ length: 40 }, () =>
        f.reviewer.review({ proposalId: proposal.id, agentId: "agent", requestId: "pending" }),
      ),
    );
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(32);
    const rejected = attempts.filter(
      (attempt): attempt is PromiseRejectedResult => attempt.status === "rejected",
    );
    expect(rejected).toHaveLength(8);
    expect(rejected.map((attempt) => (attempt.reason as Error).message)).toEqual(
      Array(8).fill("APPROVAL_SUGGESTIONS_BUSY"),
    );
  });
});
