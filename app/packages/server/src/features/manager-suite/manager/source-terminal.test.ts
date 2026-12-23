import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { ManagerStore } from "./store.js";
import { ManagerService, type ManagerAuthority } from "./service.js";
import { ManagerError } from "./errors.js";
import { approveTask, cancelTask, progressTask, proposeTask } from "./task-mutations.js";
import { proposal, fixtureTime } from "./test-fixtures.js";
import { managerDigest } from "./digest.js";
import { managerEffectiveExecution } from "./effective-execution.js";
import { ManagerExecutionWitnessSchema } from "./native-evidence/index.js";
import {
  ManagerOutcomeAttemptSchema,
  type ManagerOutcomeAttempt,
} from "./execution-outcome/index.js";
import { ManagerOutcomeAttemptSchema as StoreOutcomeSchema } from "./execution-store.js";
import {
  ManagerOutcomeAttemptSchema as PublicOutcomeSchema,
  ManagerSourceTerminalSchema as PublicTerminalSchema,
} from "./index.js";
import {
  ManagerSourceTerminalSchema,
  sealManagerSourceTerminal,
  managerSourceTerminalDigest,
  assertManagerSourceTerminal,
  type ManagerSourceTerminal,
} from "./source-terminal/index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

let directory: string;
let stores: ManagerStore[];
const principal = {
  principalKey: "owner",
  principalId: "actual-approver",
  authorityKey: "actual-current-fingerprint",
  durable: true as const,
};
const actor = (requestId: string): ManagerAuthority => ({
  principalKey: principal.principalKey,
  durablePrincipal: principal,
  requestId,
  origin: "user",
  assertCurrent() {},
  assertScope() {},
  async recheck() {},
});
const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const file = () => path.join(directory, "manager.sqlite");
const open = () => {
  const store = new ManagerStore(file(), "host", () => fixtureTime);
  stores.push(store);
  return store;
};
beforeEach(async () => {
  directory = await createTempDir("amble-manager-terminal-", { cleanup: "manual" });
  stores = [];
});
afterEach(async () => {
  stores.forEach((store) => store.close());
  if (
    path.dirname(directory) !== path.resolve(tmpdir()) ||
    !path.basename(directory).startsWith("amble-manager-terminal-")
  )
    throw new Error("Invalid temporary target");
  await removeTempDir(directory);
});

/** Explicit schema/read-only metadata fixtures. No provider/native completion or production terminal writer is claimed. */
function fixture(kind: "completed" | "cancelled" = "completed") {
  const store = open();
  const manager = store.bindResolution(
    store.beginResolution(store.reserveResolution({ kind: "host" }, "owner").record),
    { agentId: "anchor", workspaceId: "chats" },
  );
  const original = proposal();
  const proposed = proposeTask(
    store,
    { action: "propose", managerId: manager.id, request: "Exact task", proposal: original },
    original,
    actor("propose"),
  );
  approveTask(
    store,
    {
      action: "approve",
      taskId: proposed.id,
      expectedRevision: proposed.revision,
      proposalRevision: original.revision,
      proposalDigest: original.digest,
    },
    actor("human-approve"),
  );
  let stored = store.getTask(proposed.id, "owner")!;
  let outcome: ManagerOutcomeAttempt | null = null;
  if (kind === "completed") {
    progressTask(store, stored, "unit-reviewed-result", {
      state: "in_review",
      review: {
        attemptId: "unit-review",
        resultRevision: stored.task.resultRevision,
        status: "passed",
        turnId: "unit-review-turn",
        itemId: "unit-review-epoch:2",
        evidenceDigest: sha("unit-evidence"),
        outputDigests: [],
        summary: "Unit metadata review",
      },
    });
    stored = store.getTask(proposed.id, "owner")!;
    const prompt = "Unit outcome request",
      text = '{"meetsOutcome":true,"summary":"Unit metadata verdict"}';
    const witness = ManagerExecutionWitnessSchema.parse({
      parentId: manager.agentId,
      requestId: "unit-outcome",
      queueTaskId: "unit-outcome",
      agentId: manager.agentId,
      hostId: manager.hostId,
      messageId: "unit-outcome",
      conversation: { provider: "claude", nativeId: "unit-native-conversation" },
      turnId: "unit-outcome-turn",
      terminal: { turnId: "unit-outcome-turn", status: "completed" },
      user: { epoch: "unit-epoch", sequence: 1, itemId: "unit-epoch:1", textDigest: sha(prompt) },
      assistant: {
        epoch: "unit-epoch",
        sequence: 2,
        itemId: "unit-epoch:2",
        textDigest: sha(text),
        text,
      },
      objectiveDigest: sha(prompt),
      promptDigest: sha(prompt),
      completedAt: fixtureTime,
    });
    outcome = ManagerOutcomeAttemptSchema.parse({
      version: 1,
      principalKey: principal.principalKey,
      authorityKey: principal.authorityKey,
      taskId: stored.task.id,
      messageId: witness.messageId,
      proposalRevision: original.revision,
      proposalDigest: original.digest,
      resultRevision: stored.task.resultRevision,
      reviewDigest: managerDigest(stored.task.review),
      inspectionDigest: sha("unit-inspection"),
      state: "completed",
      witness,
    });
  }
  const before = store.getTask(proposed.id, "owner")!;
  if (kind === "cancelled")
    cancelTask(
      store,
      { action: "cancel", taskId: before.task.id, expectedRevision: before.task.revision },
      actor("actual-cancel-CAS"),
    );
  else progressTask(store, before, "unit-completed-CAS", { state: "complete" });
  stored = store.getTask(proposed.id, "owner")!;
  const execution = managerEffectiveExecution(stored).execution;
  const terminal = sealManagerSourceTerminal({
    version: 1,
    taskId: stored.task.id,
    managerId: manager.id,
    hostId: manager.hostId,
    principal,
    proposalRevision: original.revision,
    proposalDigest: original.digest,
    execution,
    taskRevisionBefore: before.task.revision,
    taskRevisionAfter: stored.task.revision,
    recordedAt: fixtureTime,
    terminal: outcome
      ? {
          kind: "completed",
          resultRevision: outcome.resultRevision,
          reviewDigest: outcome.reviewDigest,
          inspectionDigest: outcome.inspectionDigest,
          outcomeMessageId: outcome.messageId,
          outcomeWitness: outcome.witness!,
        }
      : { kind: "cancelled", resultRevision: stored.task.resultRevision },
  });
  return {
    store,
    terminal,
    outcome,
    input: {
      manager,
      task: stored.task,
      principal,
      approvedEnvelope: original,
      execution,
      outcome,
    },
  };
}

function seed(receipt: ManagerSourceTerminal, outcome: ManagerOutcomeAttempt | null) {
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
  const database = new DatabaseSync(file());
  try {
    database
      .prepare("INSERT INTO manager_records(kind,id,body) VALUES('source-terminal',?,?)")
      .run(receipt.taskId, JSON.stringify(receipt));
    if (outcome)
      database
        .prepare("INSERT INTO manager_records(kind,id,body) VALUES('outcome',?,?)")
        .run(managerDigest(outcome.messageId), JSON.stringify(outcome));
  } finally {
    database.close();
  }
}

test("extracted outcome schema is the exact existing public owner and retains uncertain/witness-optional contract", () => {
  expect(StoreOutcomeSchema).toBe(ManagerOutcomeAttemptSchema);
  expect(PublicOutcomeSchema).toBe(ManagerOutcomeAttemptSchema);
  expect(PublicTerminalSchema).toBe(ManagerSourceTerminalSchema);
  const { outcome } = fixture();
  const { witness: _witness, ...body } = outcome!;
  expect(
    ManagerOutcomeAttemptSchema.parse({ ...body, state: "uncertain" }).witness,
  ).toBeUndefined();
  expect(() => ManagerOutcomeAttemptSchema.parse({ ...body, state: "failed" })).toThrow();
  expect(() => ManagerOutcomeAttemptSchema.parse({ ...body, labelAuthority: "owner" })).toThrow();
});

test.each(["completed", "cancelled"] as const)(
  "%s receipt identity covers full immutable body and exact terminal CAS",
  (kind) => {
    const { terminal, input } = fixture(kind);
    expect(managerSourceTerminalDigest(terminal)).toBe(terminal.id);
    expect(() => assertManagerSourceTerminal(terminal, input)).not.toThrow();
    expect(
      ManagerSourceTerminalSchema.safeParse({ ...terminal, taskId: "borrowed-task" }).success,
    ).toBe(false);
    expect(() =>
      sealManagerSourceTerminal({ ...terminal, taskRevisionAfter: terminal.taskRevisionAfter + 1 }),
    ).toThrow();
    const forged = sealManagerSourceTerminal({
      ...terminal,
      principal: { ...principal, principalId: "Owner-B" },
    });
    expect(() => assertManagerSourceTerminal(forged, input)).toThrow("MANAGER_RESULT_STALE");
    expect(() =>
      assertManagerSourceTerminal(terminal, {
        ...input,
        execution: { ...input.execution, generation: 1 },
      }),
    ).toThrow("MANAGER_RESULT_STALE");
  },
);

test.each(["reserved", "dispatching", "uncertain", "missing"] as const)(
  "completed state cannot qualify with %s native outcome attempt",
  (state) => {
    const { terminal, input, outcome } = fixture();
    expect(() =>
      assertManagerSourceTerminal(terminal, {
        ...input,
        outcome: state === "missing" ? null : { ...outcome!, state },
      }),
    ).toThrow("MANAGER_REVIEW_REQUIRED");
  },
);

test.each(["messageId", "authorityKey", "proposalDigest", "inspectionDigest"] as const)(
  "completed receipt cannot borrow native attempt %s",
  (field) => {
    const { terminal, input, outcome } = fixture();
    const value = field.endsWith("Digest") ? sha("changed") : "different-owner-reference";
    expect(() =>
      assertManagerSourceTerminal(terminal, { ...input, outcome: { ...outcome!, [field]: value } }),
    ).toThrow("MANAGER_REVIEW_REQUIRED");
  },
);

test("resealing cannot hide changed native message/turn/canonical text or order", () => {
  const { terminal } = fixture();
  if (terminal.terminal.kind !== "completed") throw new Error("Invalid fixture");
  const original = terminal.terminal;
  const witness = original.outcomeWitness;
  for (const changed of [
    { ...witness, messageId: "untracked-dispatch" },
    { ...witness, terminal: { ...witness.terminal, turnId: "other-turn" } },
    { ...witness, assistant: { ...witness.assistant, text: "Different verdict" } },
    { ...witness, assistant: { ...witness.assistant, sequence: witness.user.sequence } },
  ])
    expect(() =>
      sealManagerSourceTerminal({
        ...terminal,
        terminal: { ...original, outcomeWitness: changed },
      }),
    ).toThrow();
});

test.each(["completed", "cancelled"] as const)(
  "readonly %s getters reopen, never infer missing receipt and retain original approver guards",
  (kind) => {
    const { store, terminal, outcome, input } = fixture(kind);
    const unexpected = async () => {
      throw new Error("No conversation allocation or execution is allowed");
    };
    const service = new ManagerService({
      store,
      resolveProject: unexpected,
      allocateHost: unexpected,
      inspectManager: unexpected,
      inspectPlacement: unexpected,
      assertDeliveryCurrent: () => {},
    });
    try {
      expect(store.getSourceTerminal(terminal.taskId, "owner")).toBeNull();
      expect(() => service.getSourceTerminal(terminal.taskId, actor("missing"))).toThrow(
        "MANAGER_UNAVAILABLE",
      );
      seed(terminal, outcome);
      expect(open().getSourceTerminal(terminal.taskId, "owner")).toEqual(terminal);
      let currentGrant = true;
      const reading = {
        ...actor("read-terminal"),
        assertCurrent() {
          if (!currentGrant) throw new ManagerError("MANAGER_ACCESS_DENIED");
        },
      };
      const captured = service.getSourceTerminal(terminal.taskId, reading);
      expect(captured.task.state).toBe(kind === "completed" ? "complete" : "cancelled");
      expect(() => captured.assertCurrent()).not.toThrow();
      currentGrant = false;
      expect(() => captured.assertCurrent()).toThrow("MANAGER_ACCESS_DENIED");
      currentGrant = true;
      expect(() =>
        service.getSourceTerminal(terminal.taskId, {
          ...actor("borrow"),
          durablePrincipal: { ...principal, principalId: "Owner-B" },
        }),
      ).toThrow("MANAGER_ACCESS_DENIED");
      expect(() => store.getSourceTerminal(terminal.taskId, "device:other")).toThrow(
        "MANAGER_ACCESS_DENIED",
      );
      const revoked = {
        ...actor("revoked"),
        assertCurrent() {
          throw new ManagerError("MANAGER_ACCESS_DENIED");
        },
      };
      expect(() => service.getSourceTerminal(terminal.taskId, revoked)).toThrow(
        "MANAGER_ACCESS_DENIED",
      );
      expect(() =>
        service.getSourceTerminal(terminal.taskId, {
          ...actor("denied-scope"),
          assertScope() {
            throw new ManagerError("MANAGER_SCOPE_INVALID");
          },
        }),
      ).toThrow("MANAGER_SCOPE_INVALID");
      expect(() =>
        assertManagerSourceTerminal(terminal, {
          ...input,
          task: { ...input.task, revision: input.task.revision + 1 },
        }),
      ).toThrow("MANAGER_RESULT_STALE");
      const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
      const database = new DatabaseSync(file());
      try {
        if (outcome)
          database
            .prepare("UPDATE manager_records SET body=? WHERE kind='outcome' AND id=?")
            .run(
              JSON.stringify({ ...outcome, authorityKey: "changed-native-issuer" }),
              managerDigest(outcome.messageId),
            );
        else
          database
            .prepare("UPDATE manager_records SET body=? WHERE kind='source-terminal' AND id=?")
            .run(JSON.stringify({ ...terminal, hostId: "changed-host" }), terminal.taskId);
      } finally {
        database.close();
      }
      expect(() => captured.assertCurrent()).toThrow(
        outcome ? "MANAGER_REVIEW_REQUIRED" : "MANAGER_STORAGE_FAILED",
      );
    } finally {
      service.dispose();
    }
  },
);
