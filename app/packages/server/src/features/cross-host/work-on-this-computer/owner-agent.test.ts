import { describe, expect, it } from "vitest";
import { PARENT_AGENT_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import { CrossHostComputerBroker } from "./broker.js";
import { isOwnersOwnAgent, type OwnerAgentFacts } from "./owner-agent.js";

const child = (parent: string) => ({ labels: { [PARENT_AGENT_ID_LABEL]: parent } });
const device = (principalId: string) => ({ kind: "device" as const, principalId });

function facts(
  agents: Record<string, ReturnType<OwnerAgentFacts["getAgent"]>>,
  extra: Partial<OwnerAgentFacts> = {},
): OwnerAgentFacts {
  return {
    getAgent: (id) => agents[id] ?? null,
    isOwnerHeld: (owner) => owner?.kind === "device" && owner.principalId === "owners-phone",
    ...extra,
  };
}

describe("whose agent is asking", () => {
  it("is the owner's for this computer's chats and the owner's paired devices", () => {
    const all = facts({ here: {}, phone: { owner: device("owners-phone") }, sub: child("phone") });
    for (const id of ["here", "phone", "sub"]) expect(isOwnersOwnAgent(all, id)).toBe(true);
  });

  it("is not for a limited device, a guest, or any chat they started", () => {
    const all = facts(
      {
        limited: { owner: device("viewer") },
        sub: child("limited"),
        steered: {},
        steeredSub: child("steered"),
        shared: {},
      },
      {
        startedByLimitedDevice: (id) => id === "steered",
        isGuestTurn: (id) => id === "shared",
      },
    );
    for (const id of ["limited", "sub", "steered", "steeredSub", "shared", "unknown"])
      expect(isOwnersOwnAgent(all, id)).toBe(false);
  });
});

describe("what the computer is told", () => {
  function offering(asksForOthers: boolean) {
    const broker = new CrossHostComputerBroker({ timeoutMs: 1000 });
    const sent: { operationId: string; ownerAgent: boolean }[] = [];
    broker.register(
      {
        subscriptionId: "sub-1",
        computerId: "laptop-1",
        label: "Laptop",
        asksForOthers,
        sendExecute: (input) => sent.push(input),
        sendCancel: () => {},
      },
      new AbortController().signal,
    );
    const run = (ownerAgent: boolean) =>
      broker.execute("laptop-1", { kind: "list_files", path: "/" }, { ownerAgent });
    const answer = () => broker.receiveReply("sub-1", sent.at(-1)!.operationId, { status: "ok" });
    return { sent, run, answer };
  }

  it("says whether the owner's own agent asks", async () => {
    const computer = offering(true);
    for (const ownerAgent of [true, false]) {
      const running = computer.run(ownerAgent);
      computer.answer();
      await running;
    }
    expect(computer.sent.map((message) => message.ownerAgent)).toEqual([true, false]);
  });

  it("sends an older desktop app only the owner's agents", async () => {
    const computer = offering(false);
    await expect(computer.run(false)).rejects.toMatchObject({ code: "unavailable" });
    expect(computer.sent).toEqual([]);
    const running = computer.run(true);
    computer.answer();
    await expect(running).resolves.toMatchObject({ result: { status: "ok" } });
  });
});
