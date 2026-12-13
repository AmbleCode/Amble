import { describe, expect, it } from "vitest";
import type { Approval, Question } from "../upstream/base/mobile/src/api/generated/model";
import { waitingByBot } from "./api/attention";

function approval(id: string, botId: string, status: Approval["status"] = "pending"): Approval {
  return { id, status, action: { botId } } as unknown as Approval;
}

function question(id: string, botId: string): Question {
  return { id, botId } as unknown as Question;
}

describe("what waits on the person, by Bot", () => {
  it("groups pending approvals and questions under the Bot that asked, most first", () => {
    const groups = waitingByBot(
      [approval("a1", "writer"), approval("a2", "scout"), approval("a3", "scout")],
      [question("q1", "scout"), question("q2", "helper")],
    );
    expect(
      groups.map((group) => [group.botId, group.approvals.length, group.questions.length]),
    ).toEqual([
      ["scout", 2, 1],
      ["writer", 1, 0],
      ["helper", 0, 1],
    ]);
  });

  it("leaves out approvals that no longer wait", () => {
    const groups = waitingByBot(
      [approval("a1", "writer", "approved"), approval("a2", "writer", "denied")],
      [],
    );
    expect(groups).toEqual([]);
  });

  it("keeps the host's order between Bots that wait on as much", () => {
    const groups = waitingByBot([approval("a1", "writer"), approval("a2", "scout")], []);
    expect(groups.map((group) => group.botId)).toEqual(["writer", "scout"]);
  });
});
