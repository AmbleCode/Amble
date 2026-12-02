import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ManagerPeerPayloadSchema } from "./manager-peer.js";
import {
  createManagerPeerExecutionDispatchSchema,
  createManagerPeerTerminalSchema,
  ManagerPeerExecutionDispatchCarrierSchema,
  ManagerPeerExecutionRefSchema,
  ManagerPeerProducerOwnerSchema,
} from "./manager-peer-execution.js";

const execution = { generation: 2, planDigest: "a".repeat(64) };
const owner = {
  coreTaskId: "owning-native-task",
  proposalRevision: 3,
  proposalDigest: "b".repeat(64),
  executionGeneration: 2,
};
const placement = {
  hostId: "target",
  projectId: "project",
  workspaceId: "workspace",
  agentId: "actual-specialist",
  parentAgentId: null,
};
const owners = {
  witness: z.object({ committedSuccess: z.literal("success-owner") }).strict(),
  failure: z.object({ committedFailure: z.literal("failure-owner") }).strict(),
  plan: z
    .object({
      generation: z.number().int().positive(),
      proposalRevision: z.number().int().nonnegative(),
      proposalDigest: z.string().length(64),
      actualPlanOwner: z.literal("plan-owner"),
    })
    .strict(),
};

describe("Private execution carrier owner composition", () => {
  it("requires an explicit execution reference for association, plan and retirement controls", () => {
    for (const payload of [
      { operation: "associateExecution" },
      { operation: "applyExecutionPlan", packetDigest: "c".repeat(64) },
      {
        operation: "retireDelegation",
        packetDigest: "c".repeat(64),
        terminalDigest: "d".repeat(64),
      },
    ]) {
      expect(ManagerPeerPayloadSchema.safeParse(payload).success).toBe(false);
      expect(ManagerPeerPayloadSchema.parse({ ...payload, execution })).toEqual({
        ...payload,
        execution,
      });
    }
  });

  it("retains legacy subgraphs and pairs new execution references with the private packet digest", () => {
    const old = { operation: "acceptSubgraph", stepIds: ["approved-step"] };
    expect(ManagerPeerPayloadSchema.parse(old)).toEqual(old);
    expect(ManagerPeerPayloadSchema.safeParse({ ...old, execution }).success).toBe(false);
    expect(
      ManagerPeerPayloadSchema.safeParse({ ...old, packetDigest: "c".repeat(64) }).success,
    ).toBe(false);
    expect(
      ManagerPeerPayloadSchema.parse({ ...old, execution, packetDigest: "c".repeat(64) }),
    ).toMatchObject({ execution });
  });

  it("keeps actual native owning task identity distinct from execution and grant generations", () => {
    expect(ManagerPeerProducerOwnerSchema.parse(owner)).toEqual(owner);
    expect(ManagerPeerExecutionRefSchema.parse(execution)).toEqual(execution);
    expect(ManagerPeerProducerOwnerSchema.safeParse({ ...owner, grantGeneration: 2 }).success).toBe(
      false,
    );
  });

  it.each([-1, 0.5, Number.MAX_SAFE_INTEGER + 1])(
    "denies invalid execution generation %s",
    (generation) => {
      expect(ManagerPeerExecutionRefSchema.safeParse({ ...execution, generation }).success).toBe(
        false,
      );
    },
  );

  it("injects separate successful and failed native owner guards", () => {
    const schema = createManagerPeerTerminalSchema(owners);
    const base = { stepId: "approved-step", owner, execution, placement };
    expect(
      schema.safeParse({
        ...base,
        terminal: { kind: "completed", witness: { committedSuccess: "success-owner" } },
      }).success,
    ).toBe(true);
    expect(
      schema.safeParse({
        ...base,
        terminal: { kind: "failed", receipt: { committedFailure: "failure-owner" } },
      }).success,
    ).toBe(true);
    expect(
      schema.safeParse({
        ...base,
        terminal: { kind: "completed", witness: { committedFailure: "failure-owner" } },
      }).success,
    ).toBe(false);
    for (const terminal of [
      { kind: "failed", receipt: { status: "failed" } },
      { kind: "cancelled", receipt: { committedFailure: "failure-owner" } },
      { kind: "failed", witness: { committedSuccess: "success-owner" } },
    ])
      expect(schema.safeParse({ ...base, terminal }).success).toBe(false);
  });

  it("refuses empty/duplicate dispatch subsets and undeclared owner authority", () => {
    const ids = ManagerPeerExecutionDispatchCarrierSchema.shape.stepIds;
    expect(ids.parse(["a", "b"])).toEqual(["a", "b"]);
    expect(ids.safeParse([]).success).toBe(false);
    expect(ids.safeParse(["a", "a"]).success).toBe(false);
    expect(ManagerPeerProducerOwnerSchema.safeParse({ ...owner, approved: true }).success).toBe(
      false,
    );
  });

  it("uses the injected plan schema rather than accepting a model-supplied generation label", () => {
    const schema = createManagerPeerExecutionDispatchSchema(owners);
    expect(schema.shape.plan.safeParse({ generation: 2 }).success).toBe(false);
    expect(
      schema.shape.plan.parse({
        generation: 2,
        proposalRevision: 3,
        proposalDigest: "b".repeat(64),
        actualPlanOwner: "plan-owner",
      }).actualPlanOwner,
    ).toBe("plan-owner");
  });
});
