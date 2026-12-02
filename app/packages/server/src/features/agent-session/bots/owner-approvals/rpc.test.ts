import { describe, expect, it } from "vitest";
import { OwnerApprovalService } from "./service.js";
import { createBotsOwnerApprovalsRpc } from "./rpc.js";

function setup() {
  const applied: string[] = [];
  const applier = {
    currentStamp: async () => "s",
    apply: async (record: { id: string }) => {
      applied.push(record.id);
    },
  };
  const service = new OwnerApprovalService({
    appliers: { resume_runtime: applier, grant_computer: applier },
  });
  return { service, rpc: createBotsOwnerApprovalsRpc(service), applied };
}
const prepare = (service: OwnerApprovalService) =>
  service.prepare({
    kind: "resume_runtime",
    targetBotId: null,
    preparedBy: "agent-1",
    summary: "Resume Bots",
    stamp: "s",
  });

describe("song owner approvals rpc", () => {
  it("lists pending rows without the preparing agent id or stamp", async () => {
    const { service, rpc } = setup();
    await prepare(service);
    const result = await rpc.execute({ ownerAllowed: () => true }, { action: "list" });
    expect(result.approvals).toHaveLength(1);
    expect(Object.keys(result.approvals[0]!).sort()).toEqual([
      "createdAt",
      "expiresAt",
      "id",
      "kind",
      "summary",
      "targetBotId",
    ]);
  });

  it("applies only on an owner session decision", async () => {
    const { service, rpc, applied } = setup();
    const record = await prepare(service);
    await expect(
      rpc.execute(
        { ownerAllowed: () => false },
        { action: "decide", approvalId: record.id, decision: "approve" },
      ),
    ).rejects.toThrow("SONG_OWNER_APPROVAL_DENIED");
    expect(applied).toEqual([]);
    const result = await rpc.execute(
      { ownerAllowed: () => true },
      { action: "decide", approvalId: record.id, decision: "approve" },
    );
    expect(result).toMatchObject({ outcome: "approved", approvals: [] });
    expect(applied).toEqual([record.id]);
  });

  it("reports a prefixed code for an unknown approval", async () => {
    const { rpc } = setup();
    await expect(
      rpc.execute(
        { ownerAllowed: () => true },
        { action: "decide", approvalId: "nope", decision: "decline" },
      ),
    ).rejects.toThrow("SONG_OWNER_APPROVAL_NOT_FOUND");
  });
});
