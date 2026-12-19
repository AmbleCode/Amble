import { describe, expect, it } from "vitest";
import {
  APPROVAL_WINDOW_MS,
  agentDesktopApprovalCopy,
  agentDesktopCalloutText,
  nextAgentDesktopPollDelay,
  pendingApprovals,
  type AgentDesktopSessionRow,
} from "./model";

const row = (over: Partial<AgentDesktopSessionRow> = {}): AgentDesktopSessionRow => ({
  sessionId: "s1",
  agentId: "a1",
  agentName: "Reviewer",
  screenId: "screen:1",
  screenLabel: "Main display",
  state: "active",
  requestedAtMs: 1_000,
  ...over,
});

describe("agent remote desktop client model", () => {
  it("shows nothing when no session is active", () => {
    expect(agentDesktopCalloutText([], "Studio Mac")).toBeUndefined();
    expect(agentDesktopCalloutText([row({ state: "pending" })], "Studio Mac")).toBeUndefined();
  });

  it("names the agent and computer and says it cannot click or type", () => {
    const text = agentDesktopCalloutText([row()], "Studio Mac")!;
    expect(text.title).toBe("Reviewer is viewing Studio Mac");
    expect(text.description).toContain("cannot click or type");
  });

  it("summarizes several agents without naming one", () => {
    const text = agentDesktopCalloutText([row(), row({ sessionId: "s2" })], "Studio Mac")!;
    expect(text.title).toBe("2 agents are viewing Studio Mac");
  });

  it("falls back to neutral wording when names are missing", () => {
    const text = agentDesktopCalloutText([row({ agentName: " ", screenLabel: undefined })], "PC")!;
    expect(text.title).toBe("An agent is viewing PC");
    expect(text.description).toContain("a screen");
  });

  it("lists only unexpired pending requests, oldest first", () => {
    const now = 10_000_000;
    const rows = [
      row({ sessionId: "late", state: "pending", requestedAtMs: now - 1_000 }),
      row({ sessionId: "stale", state: "pending", requestedAtMs: now - APPROVAL_WINDOW_MS }),
      row({ sessionId: "early", state: "pending", requestedAtMs: now - 5_000 }),
      row({ sessionId: "live", state: "active", requestedAtMs: now - 2_000 }),
    ];
    expect(pendingApprovals(rows, now).map((r) => r.sessionId)).toEqual(["early", "late"]);
  });

  it("approval copy states agent, computer, scope, session limit and expiry", () => {
    const copy = agentDesktopApprovalCopy(row({ state: "pending" }), "Studio Mac");
    expect(copy.title).toBe("Let Reviewer view Studio Mac?");
    expect(copy.body).toMatch(/still images/);
    expect(copy.body).toMatch(/cannot click or type/);
    expect(copy.body).toMatch(/this one session only/);
    expect(copy.body).toMatch(/expires in 2 minutes/);
    expect(copy.approveLabel).not.toBe(copy.denyLabel);
  });

  it("polls steadily, backs off after failures up to a cap, and resets", () => {
    expect(nextAgentDesktopPollDelay(0)).toBe(3000);
    expect(nextAgentDesktopPollDelay(1)).toBe(6000);
    expect(nextAgentDesktopPollDelay(3)).toBe(24_000);
    expect(nextAgentDesktopPollDelay(50)).toBe(60_000);
  });

  it("names an agent from another computer as such, in the note and the approval prompt", () => {
    const remote = row({ agentId: "srv-a:ag1", agentName: undefined });
    expect(agentDesktopCalloutText([remote], "Studio Mac")!.title).toBe(
      "An agent on another computer is viewing Studio Mac",
    );
    expect(agentDesktopApprovalCopy({ ...remote, state: "pending" }, "Studio Mac").title).toBe(
      "Let an agent on another computer view Studio Mac?",
    );
  });

  it("says an agent with control can click and type, in the note and the prompt", () => {
    const text = agentDesktopCalloutText([row({ control: true })], "Studio Mac")!;
    expect(text.title).toBe("Reviewer is controlling Studio Mac");
    expect(text.description).toContain("click and type");
    const copy = agentDesktopApprovalCopy(row({ state: "pending", control: true }), "Studio Mac");
    expect(copy.approveLabel).toBe("Allow control");
    expect(copy.body).toContain("click and type as you");
  });
});
