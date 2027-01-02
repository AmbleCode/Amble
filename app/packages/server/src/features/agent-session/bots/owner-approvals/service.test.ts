import { describe, expect, it } from "vitest";
import { setAmbleGatesOff } from "../../../safety/amble-permissions/index.js";
import { OWNER_APPROVAL_TTL_MS, OwnerApprovalError, OwnerApprovalService } from "./service.js";

function harness(initialStamp = "r1") {
  let now = 1_000;
  let stamp = initialStamp;
  const applied: string[] = [];
  const answers: Array<string | undefined> = [];
  const audit: string[] = [];
  let failApply = false;
  let failAudit = false;
  const applier = {
    currentStamp: async () => stamp,
    apply: async (record: { id: string }, answer?: string) => {
      if (failApply) throw new Error("boom");
      applied.push(record.id);
      answers.push(answer);
    },
  };
  const service = new OwnerApprovalService({
    appliers: { resume_runtime: applier, grant_computer: applier, computer_action: applier },
    audit: (event) => {
      if (failAudit && event.outcome === "approved") throw new Error("audit down");
      audit.push(`${event.kind}:${event.outcome}${event.answer ? `:${event.answer}` : ""}`);
    },
    now: () => now,
    newId: (() => {
      let n = 0;
      return () => `a${++n}`;
    })(),
  });
  return {
    service,
    applied,
    answers,
    audit,
    advance: (ms: number) => {
      now += ms;
    },
    setStamp: (value: string) => {
      stamp = value;
    },
    failApply: () => {
      failApply = true;
    },
    failAudit: () => {
      failAudit = true;
    },
  };
}

const input = {
  kind: "resume_runtime" as const,
  targetBotId: null,
  preparedBy: "agent-1",
  summary: "Resume Bots",
  stamp: "r1",
};

async function code(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error instanceof OwnerApprovalError ? error.code : "other";
  }
  return "none";
}

describe("OwnerApprovalService", () => {
  it("applies nothing until the owner approves", async () => {
    const h = harness();
    const record = await h.service.prepare(input);
    expect(h.applied).toEqual([]);
    expect((await h.service.statusFor(record.id, "agent-1")).outcome).toBe("pending");
    await expect(h.service.decide(record.id, "approve")).resolves.toBe("approved");
    expect(h.applied).toEqual([record.id]);
    expect((await h.service.statusFor(record.id, "agent-1")).outcome).toBe("approved");
  });

  it("applies once, so a repeated approval cannot replay", async () => {
    const h = harness();
    const record = await h.service.prepare(input);
    await h.service.decide(record.id, "approve");
    expect(await code(h.service.decide(record.id, "approve"))).toBe("OWNER_APPROVAL_NOT_FOUND");
    expect(h.applied).toHaveLength(1);
  });

  it("declines without applying", async () => {
    const h = harness();
    const record = await h.service.prepare(input);
    await expect(h.service.decide(record.id, "decline")).resolves.toBe("declined");
    expect(h.applied).toEqual([]);
  });

  it("fails closed when the revision changed after preparing", async () => {
    const h = harness();
    const record = await h.service.prepare(input);
    h.setStamp("r2");
    expect(await code(h.service.decide(record.id, "approve"))).toBe("OWNER_APPROVAL_STALE");
    expect(h.applied).toEqual([]);
    expect((await h.service.statusFor(record.id, "agent-1")).outcome).toBe("stale");
  });

  it("expires after ten minutes and cannot be approved late", async () => {
    const h = harness();
    const record = await h.service.prepare(input);
    h.advance(OWNER_APPROVAL_TTL_MS + 1);
    expect(await code(h.service.decide(record.id, "approve"))).toBe("OWNER_APPROVAL_EXPIRED");
    expect(h.applied).toEqual([]);
    expect(h.audit).toContain("resume_runtime:expired");
  });

  it("reports a failed apply and does not leave it pending", async () => {
    const h = harness();
    const record = await h.service.prepare(input);
    h.failApply();
    expect(await code(h.service.decide(record.id, "approve"))).toBe("OWNER_APPROVAL_APPLY_FAILED");
    expect(await h.service.listPending()).toEqual([]);
  });

  it("lets only the preparing agent read its request", async () => {
    const h = harness();
    const record = await h.service.prepare(input);
    expect(await code(h.service.statusFor(record.id, "agent-2"))).toBe("OWNER_APPROVAL_DENIED");
    await h.service.decide(record.id, "decline");
    expect(await code(h.service.statusFor(record.id, "agent-2"))).toBe("OWNER_APPROVAL_DENIED");
  });

  it("returns the existing request for an identical prepare", async () => {
    const h = harness();
    const first = await h.service.prepare(input);
    const second = await h.service.prepare(input);
    expect(second.id).toBe(first.id);
    expect(await h.service.listPending()).toHaveLength(1);
  });

  it("caps pending requests", async () => {
    const h = harness();
    for (let i = 0; i < 32; i += 1) await h.service.prepare({ ...input, preparedBy: `agent-${i}` });
    expect(await code(h.service.prepare({ ...input, preparedBy: "agent-x" }))).toBe(
      "OWNER_APPROVAL_LIMIT",
    );
  });

  it("records prepared and decided outcomes in the audit", async () => {
    const h = harness();
    const record = await h.service.prepare(input);
    await h.service.decide(record.id, "approve");
    expect(h.audit).toEqual(["resume_runtime:prepared", "resume_runtime:approved"]);
  });

  it("accepts a standing answer only when the record offered it and the kind may have one", async () => {
    const h = harness();
    const record = await h.service.prepare({
      ...input,
      kind: "computer_action",
      actionKind: "send",
      answers: ["once", "conversation", "always"],
    });
    await expect(h.service.decide(record.id, "approve", "conversation")).resolves.toBe("approved");
    expect(h.answers).toEqual(["conversation"]);
    expect(h.audit).toContain("computer_action:approved:conversation");
  });

  it("refuses an answer the record did not offer", async () => {
    const h = harness();
    const record = await h.service.prepare({
      ...input,
      kind: "computer_action",
      actionKind: "send",
    });
    expect(await code(h.service.decide(record.id, "approve", "always"))).toBe(
      "OWNER_APPROVAL_DENIED",
    );
    expect(h.applied).toEqual([]);
    expect(await h.service.listPending()).toHaveLength(1);
  });

  it("refuses a standing answer for pay, share, credential_change or other", async () => {
    const h = harness();
    for (const kind of ["pay", "share", "credential_change", "other"] as const) {
      const record = await h.service.prepare({
        ...input,
        kind: "computer_action",
        actionKind: kind,
        answers: ["once", "conversation"],
      });
      expect(await code(h.service.decide(record.id, "approve", "conversation"))).toBe(
        "OWNER_APPROVAL_DENIED",
      );
    }
    expect(h.applied).toEqual([]);
  });

  it("denies an approval when the audit row cannot be written", async () => {
    const h = harness();
    const record = await h.service.prepare({ ...input, kind: "computer_action" });
    h.failAudit();
    expect(await code(h.service.decide(record.id, "approve"))).toBe(
      "OWNER_APPROVAL_AUDIT_UNAVAILABLE",
    );
    expect(h.applied).toEqual([]);
    // The record stays pending so the Owner can try again once the audit store recovers.
    expect(await h.service.listPending()).toHaveLength(1);
  });

  it("a denial does not need an audit row and cannot be combined with an answer", async () => {
    const h = harness();
    const record = await h.service.prepare({ ...input, kind: "computer_action" });
    await expect(h.service.decide(record.id, "decline")).resolves.toBe("declined");
    const second = await h.service.prepare({ ...input, kind: "computer_action", stamp: "r2" });
    expect(await code(h.service.decide(second.id, "decline", "once"))).toBe(
      "OWNER_APPROVAL_DENIED",
    );
  });
});

describe("with Amble permissions off", () => {
  it("applies a change at once but leaves a payment to the owner", async () => {
    setAmbleGatesOff(async () => true);
    try {
      const h = harness();
      await h.service.prepare(input);
      expect(h.applied).toEqual(["a1"]);
      expect(h.service.hasPendingPayment()).toBe(false);
      await h.service.prepare({ ...input, kind: "computer_action", actionKind: "pay" });
      expect(h.applied).toEqual(["a1"]);
      expect(h.service.hasPendingPayment()).toBe(true);
      await h.service.decide("a2", "approve");
      expect(h.applied).toEqual(["a1", "a2"]);
      expect(h.service.hasPendingPayment()).toBe(false);
      // With them on, a waiting payment card blocks nothing it did not before.
      setAmbleGatesOff(async () => false);
      await h.service.prepare({
        ...input,
        kind: "computer_action",
        actionKind: "pay",
        stamp: "r2",
      });
      expect(h.service.hasPendingPayment()).toBe(false);
    } finally {
      setAmbleGatesOff(null);
    }
  });
});
