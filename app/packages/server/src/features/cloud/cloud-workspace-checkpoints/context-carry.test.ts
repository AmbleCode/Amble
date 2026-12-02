import { describe, expect, test, vi } from "vitest";
import {
  CHECKPOINT_CODES,
  CONTEXT_CARRY_LIMITS,
  captureCarriedContext,
  startCloudAgentWithCarriedContext,
  type CarriedContextCaptureDependencies,
  type CarriedHistory,
  type CheckpointScope,
} from "./index.js";

const scope: CheckpointScope = {
  principalId: "owner",
  projectId: "project",
  workspaceId: "workspace",
  cloudComputerId: "cloud",
};
const history = (n: number, text = "hello"): CarriedHistory => ({
  agentId: "agent1",
  historyRevision: "rev1",
  messages: Array.from({ length: n }, (_, i) => ({
    role: i % 2 ? ("assistant" as const) : ("user" as const),
    text: `${text} ${i}`,
  })),
});

function deps(over: Partial<CarriedContextCaptureDependencies> = {}) {
  const read = vi.fn(async (s: CheckpointScope, id: string) =>
    s.principalId === "owner" && id === "agent1" ? history(4) : null,
  );
  const validateContinuation = vi.fn(async () => true);
  return {
    read,
    validateContinuation,
    value: {
      webAccessEnabled: () => true,
      history: { read },
      validateContinuation,
      ...over,
    } as CarriedContextCaptureDependencies,
  };
}
const current = { mode: "current", agentId: "agent1" } as const;

describe("carried conversation context", () => {
  test("reports clipping within one long message", async () => {
    const d = deps({ history: { read: async () => history(1, "x".repeat(2000)) } });
    const result = await captureCarriedContext(d.value, scope, current);
    expect(result).toMatchObject({ status: "captured", truncated: true });
  });

  test("rechecks every explicitly selected conversation before delivering context", async () => {
    const validate = vi.fn(
      async (_scope: CheckpointScope, ref: { agentId: string }) => ref.agentId !== "agent2",
    );
    const d = deps({
      history: { read: async (_scope, agentId) => ({ ...history(1), agentId }) },
      validateContinuation: validate,
    });
    const result = await captureCarriedContext(d.value, scope, {
      mode: "selected",
      agentIds: ["agent1", "agent2"],
    });
    expect(result).toMatchObject({ status: "not_carried", code: CHECKPOINT_CODES.DENIED });
    expect(validate).toHaveBeenCalledTimes(2);
  });
  test("captures a reference and the fixture cloud agent receives the labeled summary", async () => {
    const d = deps();
    const result = await captureCarriedContext(d.value, scope, current);
    expect(result.status).toBe("captured");
    if (result.status !== "captured") return;
    expect(result.continuation).toMatchObject({ agentId: "agent1", historyRevision: "rev1" });
    const start = vi.fn(async (_input: { initialContext: string | null }) => ({
      agentId: "cloud-agent",
    }));
    const scanner = { scan: vi.fn(async () => ({ flagged: true, note: "odd" })) };
    const started = await startCloudAgentWithCarriedContext(
      { start },
      {
        manifest: { continuation: result.continuation },
        continuationText: result.continuation.summary,
      },
      scanner,
    );
    const text = start.mock.calls[0][0].initialContext!;
    expect(text).toContain("Handed-off context from the source computer");
    expect(text).toContain("hello 0");
    expect(text).toContain("Advisory");
    expect(started.context?.scan).toBe("flagged");
    expect(text).not.toMatch(/resume/iu);
  });

  test("no carried context starts a plain agent", async () => {
    const start = vi.fn(async (_input: { initialContext: string | null }) => ({ agentId: "a" }));
    await startCloudAgentWithCarriedContext(
      { start },
      { manifest: { continuation: null }, continuationText: null },
    );
    expect(start).toHaveBeenCalledWith({ initialContext: null });
  });

  test("denied validation blocks capture truthfully", async () => {
    const d = deps({ validateContinuation: async () => false });
    const result = await captureCarriedContext(d.value, scope, current);
    expect(result).toMatchObject({ status: "not_carried", code: CHECKPOINT_CODES.DENIED });
    expect((result as { message: string }).message).toContain("not carried");
  });

  test("failed validation blocks capture without throwing", async () => {
    const d = deps({
      validateContinuation: async () => {
        throw new Error("down");
      },
    });
    const result = await captureCarriedContext(d.value, scope, current);
    expect(result).toMatchObject({ status: "not_carried", code: CHECKPOINT_CODES.UNAVAILABLE });
  });

  test("Web Access off denies before any history or authority call", async () => {
    const d = deps({ webAccessEnabled: () => false });
    await expect(captureCarriedContext(d.value, scope, current)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.DENIED,
    });
    expect(d.read).not.toHaveBeenCalled();
    expect(d.validateContinuation).not.toHaveBeenCalled();
  });

  test("another principal's history is denied", async () => {
    const d = deps();
    const result = await captureCarriedContext(
      d.value,
      { ...scope, principalId: "someone-else" },
      current,
    );
    expect(result).toMatchObject({ status: "not_carried", code: CHECKPOINT_CODES.DENIED });
    expect(d.validateContinuation).not.toHaveBeenCalled();
  });

  test("oversized history is truncated deterministically, newest kept", async () => {
    const big = history(400, "x".repeat(300));
    const d = deps({ history: { read: async () => big } });
    const a = await captureCarriedContext(d.value, scope, current);
    const b = await captureCarriedContext(d.value, scope, current);
    expect(a).toEqual(b);
    if (a.status !== "captured") throw new Error("expected capture");
    expect(a.truncated).toBe(true);
    expect(a.continuation.summary.length).toBeLessThanOrEqual(CONTEXT_CARRY_LIMITS.summaryChars);
    expect(a.continuation.summary).toContain("earlier messages omitted");
    expect(a.continuation.summary).toContain(" 399");
  });

  test("credentials are redacted and selection is bounded", async () => {
    const secret: CarriedHistory = {
      ...history(1),
      messages: [{ role: "user", text: "ok\napi_key = abcdefghijklmnop1234" }],
    };
    const d = deps({ history: { read: async () => secret } });
    const r = await captureCarriedContext(d.value, scope, current);
    if (r.status !== "captured") throw new Error("expected capture");
    expect(r.continuation.summary).toContain("[redacted]");
    expect(r.continuation.summary).not.toContain("abcdefghijklmnop");
    await expect(
      captureCarriedContext(d.value, scope, {
        mode: "selected",
        agentIds: ["a", "b", "c", "d", "e", "f"],
      }),
    ).rejects.toMatchObject({ code: CHECKPOINT_CODES.INVALID });
  });
});
