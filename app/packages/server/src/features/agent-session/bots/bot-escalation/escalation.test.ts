import { describe, expect, it, vi } from "vitest";
import { AskPersonInputSchema, BotEscalationService, type EscalationPorts } from "./index.js";

function ports(overrides: Partial<EscalationPorts> = {}): EscalationPorts {
  return {
    authorize: vi.fn(async () => true),
    resolveTarget: vi.fn(async () => ({ conversationId: "conv-1", ownerVisible: true })),
    raiseNeedsInput: vi.fn(async () => ({ escalationId: "esc-1" })),
    record: vi.fn(async () => undefined),
    now: () => 1000,
    ...overrides,
  };
}

describe("ask_person escalation", () => {
  it("raises needs-input in the host-resolved conversation and records escalated", async () => {
    const p = ports();
    const result = await new BotEscalationService(p).askPerson("bot-1", {
      question: "Approve the refund?",
    });
    expect(result).toEqual({
      outcome: "escalated",
      escalationId: "esc-1",
      conversationId: "conv-1",
    });
    expect(p.raiseNeedsInput).toHaveBeenCalledWith(
      expect.objectContaining({ agentId: "bot-1", conversationId: "conv-1", urgency: "normal" }),
    );
    expect(p.record).toHaveBeenCalledWith({ agentId: "bot-1", at: 1000, outcome: result });
  });

  it("removes an echoed memory block from the question, context and choices", async () => {
    const p = ports();
    const fence = "<memory-context>\nowner likes tabs\n</memory-context>";
    await new BotEscalationService(p).askPerson("bot-1", {
      question: `Ship it? ${fence}`,
      context: fence,
      choices: ["yes", fence],
    });
    expect(p.raiseNeedsInput).toHaveBeenCalledWith(
      expect.objectContaining({ question: "Ship it?", context: undefined, choices: ["yes"] }),
    );
  });

  it("does not raise a question that was only memory", async () => {
    const p = ports();
    const result = await new BotEscalationService(p).askPerson("bot-1", {
      question: "<memory-context>\nonly memory",
      context: "a real reason",
    });
    expect(result).toEqual({ outcome: "escalation_failed", code: "ESCALATION_RAISE_FAILED" });
    expect(p.raiseNeedsInput).not.toHaveBeenCalled();
  });

  it("rejects any destination-shaped field", () => {
    for (const extra of [{ conversationId: "x" }, { email: "a@b.c" }, { url: "https://x" }]) {
      expect(AskPersonInputSchema.safeParse({ question: "q", ...extra }).success).toBe(false);
    }
  });

  it("fails with escalation_failed when denied, without raising", async () => {
    const p = ports({ authorize: vi.fn(async () => false) });
    const result = await new BotEscalationService(p).askPerson("bot-1", { question: "q" });
    expect(result).toEqual({ outcome: "escalation_failed", code: "ESCALATION_DENIED" });
    expect(p.raiseNeedsInput).not.toHaveBeenCalled();
    expect(p.record).toHaveBeenCalledOnce();
  });

  it("fails when there is no conversation or it is not owner visible", async () => {
    const none = ports({ resolveTarget: vi.fn(async () => null) });
    expect(await new BotEscalationService(none).askPerson("b", { question: "q" })).toEqual({
      outcome: "escalation_failed",
      code: "ESCALATION_NO_CONVERSATION",
    });
    const hidden = ports({
      resolveTarget: vi.fn(async () => ({ conversationId: "c", ownerVisible: false })),
    });
    expect(await new BotEscalationService(hidden).askPerson("b", { question: "q" })).toEqual({
      outcome: "escalation_failed",
      code: "ESCALATION_NOT_OWNER_VISIBLE",
    });
    expect(hidden.raiseNeedsInput).not.toHaveBeenCalled();
  });

  it("reports ESCALATION_RAISE_FAILED when the notification owner throws", async () => {
    const p = ports({
      raiseNeedsInput: vi.fn(async () => {
        throw new Error("boom");
      }),
    });
    expect(await new BotEscalationService(p).askPerson("b", { question: "q" })).toEqual({
      outcome: "escalation_failed",
      code: "ESCALATION_RAISE_FAILED",
    });
  });

  it("still returns the outcome when recording fails", async () => {
    const p = ports({
      record: vi.fn(async () => {
        throw new Error("disk");
      }),
    });
    const result = await new BotEscalationService(p).askPerson("b", { question: "q" });
    expect(result.outcome).toBe("escalated");
  });
});
