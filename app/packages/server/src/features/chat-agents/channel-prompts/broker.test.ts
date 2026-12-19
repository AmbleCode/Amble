import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  APPROVAL_IN_AMBLE_NOTE,
  ChannelPromptBroker,
  MAX_LIVE_PROMPTS,
  PROMPT_TTL_MS,
} from "./broker.js";
import type { ChannelPromptSurface, CodePromptRequest, ApprovalPromptRequest } from "./types.js";

interface Harness {
  broker: ChannelPromptBroker;
  code: CodePromptRequest[];
  approval: ApprovalPromptRequest[];
  withdrawn: Array<{ token: string; reason: string }>;
  surface: ChannelPromptSurface;
}

function harness(over: Partial<ChannelPromptSurface> = {}): Harness {
  const code: CodePromptRequest[] = [];
  const approval: ApprovalPromptRequest[] = [];
  const withdrawn: Array<{ token: string; reason: string }> = [];
  const surface: ChannelPromptSurface = {
    capabilities: { code: true, approval: true },
    sendCodePrompt: async (request) => void code.push(request),
    sendApprovalPrompt: async (request) => void approval.push(request),
    withdraw: async (token, reason) => void withdrawn.push({ token, reason }),
    ...over,
  };
  return { broker: new ChannelPromptBroker(), code, approval, withdrawn, surface };
}
/** A surface that can send plain detail parts, recording order with the card. */
function textHarness(options: { failPart?: number; codes?: string[] } = {}) {
  const order: string[] = [];
  const parts: string[] = [];
  let calls = 0;
  const h = harness({
    async sendText(value) {
      calls += 1;
      if (options.failPart === calls) throw new Error("send failed");
      parts.push(value);
      order.push(`text:${value.slice(0, 20)}`);
    },
    sendApprovalPrompt: async (request) => {
      order.push("card");
      h.approval.push(request);
    },
  });
  h.broker = new ChannelPromptBroker({
    onDiagnostic: (code) => options.codes?.push(code),
  });
  return { ...h, order, parts };
}

const author = { platform: "telegram" as const, userId: "u1", channelId: "c1" };

describe("ChannelPromptBroker code prompts", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function begin(h: Harness, extra: { signal?: AbortSignal; allowed?: () => boolean } = {}) {
    return h.broker.beginTurn({
      agentId: "a1",
      ...author,
      surface: h.surface,
      ...(extra.signal ? { signal: extra.signal } : {}),
      ...(extra.allowed ? { authorStillAllowed: extra.allowed } : {}),
    });
  }

  it("hands the code to consume once and never returns it", async () => {
    const h = harness();
    begin(h);
    const consume = vi.fn(async () => true);
    const status = h.broker.requestCode({ agentId: "a1", label: "x", consume });
    await vi.advanceTimersByTimeAsync(0);
    const token = h.code[0]!.token;
    expect(await h.broker.submitCode({ token, ...author, code: " 123456 " })).toBe("accepted");
    expect(await status).toBe("submitted");
    expect(consume).toHaveBeenCalledExactlyOnceWith("123456");
    expect(h.withdrawn).toEqual([{ token, reason: "answered" }]);
  });

  it("refuses an answer from anyone but the turn author and keeps the prompt live", async () => {
    const h = harness();
    begin(h);
    const status = h.broker.requestCode({ agentId: "a1", label: "x", consume: async () => true });
    await vi.advanceTimersByTimeAsync(0);
    const token = h.code[0]!.token;
    const other = { token, platform: "telegram" as const, userId: "u2", code: "111111" };
    expect(await h.broker.submitCode(other)).toBe("wrong_author");
    expect(await h.broker.submitCode({ ...other, platform: "discord", userId: "u1" })).toBe(
      "wrong_author",
    );
    expect(h.broker.isLive(token)).toBe(true);
    expect(await h.broker.submitCode({ token, ...author, code: "222222" })).toBe("accepted");
    expect(await status).toBe("submitted");
  });

  it("settles once: a duplicate submit is ended and consume runs once", async () => {
    const h = harness();
    begin(h);
    const consume = vi.fn(async () => true);
    const status = h.broker.requestCode({ agentId: "a1", label: "x", consume });
    await vi.advanceTimersByTimeAsync(0);
    const token = h.code[0]!.token;
    const first = h.broker.submitCode({ token, ...author, code: "111111" });
    const second = h.broker.submitCode({ token, ...author, code: "111111" });
    expect(await second).toBe("ended");
    expect(await first).toBe("accepted");
    await status;
    expect(consume).toHaveBeenCalledTimes(1);
  });

  it("reports a failed fill without echoing the error", async () => {
    const h = harness();
    begin(h);
    const status = h.broker.requestCode({
      agentId: "a1",
      label: "x",
      consume: async () => {
        throw new Error("boom 424242");
      },
    });
    await vi.advanceTimersByTimeAsync(0);
    const outcome = await h.broker.submitCode({
      token: h.code[0]!.token,
      ...author,
      code: "424242",
    });
    expect(outcome).toBe("failed");
    expect(await status).toBe("consume_failed");
  });

  it("rejects a malformed code without spending the prompt", async () => {
    const h = harness();
    begin(h);
    const status = h.broker.requestCode({ agentId: "a1", label: "x", consume: async () => true });
    await vi.advanceTimersByTimeAsync(0);
    const token = h.code[0]!.token;
    expect(await h.broker.submitCode({ token, ...author, code: "   " })).toBe("invalid_code");
    expect(await h.broker.submitCode({ token, ...author, code: "x".repeat(33) })).toBe(
      "invalid_code",
    );
    expect(h.broker.isLive(token)).toBe(true);
    await h.broker.submitCode({ token, ...author, code: "123456" });
    expect(await status).toBe("submitted");
  });

  it("refuses an answer once the request ended with the turn", async () => {
    const h = harness();
    const end = begin(h);
    const status = h.broker.requestCode({ agentId: "a1", label: "x", consume: async () => true });
    await vi.advanceTimersByTimeAsync(0);
    const token = h.code[0]!.token;
    end();
    expect(await status).toBe("cancelled");
    expect(await h.broker.submitCode({ token, ...author, code: "123456" })).toBe("ended");
    expect(h.withdrawn).toEqual([{ token, reason: "cancelled" }]);
  });

  it("honours stop within one wait slice and refuses a submit after stop", async () => {
    const h = harness();
    const stop = new AbortController();
    begin(h, { signal: stop.signal });
    const consume = vi.fn(async () => true);
    const status = h.broker.requestCode({ agentId: "a1", label: "x", consume });
    await vi.advanceTimersByTimeAsync(0);
    const token = h.code[0]!.token;
    stop.abort();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await status).toBe("cancelled");
    expect(await h.broker.submitCode({ token, ...author, code: "123456" })).toBe("ended");
    expect(consume).not.toHaveBeenCalled();
  });

  it("expires and then refuses the answer", async () => {
    const h = harness();
    begin(h);
    const status = h.broker.requestCode({ agentId: "a1", label: "x", consume: async () => true });
    await vi.advanceTimersByTimeAsync(0);
    const token = h.code[0]!.token;
    await vi.advanceTimersByTimeAsync(PROMPT_TTL_MS + 1_000);
    expect(await status).toBe("expired");
    expect(await h.broker.submitCode({ token, ...author, code: "123456" })).toBe("ended");
  });

  it("allows one live prompt per turn", async () => {
    const h = harness();
    begin(h);
    void h.broker.requestCode({ agentId: "a1", label: "x", consume: async () => true });
    expect(
      await h.broker.requestCode({ agentId: "a1", label: "y", consume: async () => true }),
    ).toBe("busy");
  });

  it("caps live prompts across the host", async () => {
    const h = harness();
    for (let i = 0; i < MAX_LIVE_PROMPTS; i += 1) {
      h.broker.beginTurn({ agentId: `a${i}`, ...author, surface: h.surface });
      void h.broker.requestCode({ agentId: `a${i}`, label: "x", consume: async () => true });
    }
    h.broker.beginTurn({ agentId: "over", ...author, surface: h.surface });
    expect(
      await h.broker.requestCode({ agentId: "over", label: "x", consume: async () => true }),
    ).toBe("busy");
    h.broker.dispose();
  });

  it("offers nothing without a registered turn or the capability", async () => {
    const h = harness();
    expect(h.broker.chatCodeAvailable("a1")).toBe(false);
    expect(
      await h.broker.requestCode({ agentId: "a1", label: "x", consume: async () => true }),
    ).toBe("unavailable");
    const bare = harness({ capabilities: { code: false, approval: false } });
    bare.broker.beginTurn({ agentId: "a1", ...author, surface: bare.surface });
    expect(
      await bare.broker.requestCode({ agentId: "a1", label: "x", consume: async () => true }),
    ).toBe("unavailable");
  });

  it("stops answering when the author leaves the allowlist", async () => {
    const h = harness();
    let allowed = true;
    begin(h, { allowed: () => allowed });
    void h.broker.requestCode({ agentId: "a1", label: "x", consume: async () => true });
    await vi.advanceTimersByTimeAsync(0);
    allowed = false;
    expect(await h.broker.submitCode({ token: h.code[0]!.token, ...author, code: "1" })).toBe(
      "not_allowed",
    );
  });

  it("reports send_failed when the card cannot be posted", async () => {
    const h = harness({
      sendCodePrompt: async () => {
        throw new Error("offline");
      },
    });
    begin(h);
    expect(
      await h.broker.requestCode({ agentId: "a1", label: "x", consume: async () => true }),
    ).toBe("send_failed");
  });

  it("finds the live code prompt for an author in a channel", async () => {
    const h = harness();
    begin(h);
    void h.broker.requestCode({ agentId: "a1", label: "x", consume: async () => true });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.broker.liveCodeTokenFor(author)).toBe(h.code[0]!.token);
    expect(h.broker.liveCodeTokenFor({ ...author, userId: "u2" })).toBeUndefined();
  });
});

describe("ChannelPromptBroker approvals", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("settles on the author's decision and refuses others and replays", async () => {
    const h = harness();
    h.broker.beginTurn({ agentId: "a1", ...author, surface: h.surface });
    const status = h.broker.requestApproval({ agentId: "a1", title: "Run", detail: "d" });
    await vi.advanceTimersByTimeAsync(0);
    const token = h.approval[0]!.token;
    expect(h.broker.decide({ token, ...author, userId: "u2", approve: true })).toBe("wrong_author");
    expect(h.broker.decide({ token, ...author, approve: true })).toBe("accepted");
    expect(await status).toBe("approved");
    expect(h.broker.decide({ token, ...author, approve: false })).toBe("ended");
  });

  it("does not let a code token answer an approval or the reverse", async () => {
    const h = harness();
    h.broker.beginTurn({ agentId: "a1", ...author, surface: h.surface });
    void h.broker.requestCode({ agentId: "a1", label: "x", consume: async () => true });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.broker.decide({ token: h.code[0]!.token, ...author, approve: true })).toBe("ended");
  });

  it("a fresh broker (restart) treats an old card as ended", () => {
    const fresh = new ChannelPromptBroker();
    expect(fresh.decide({ token: "old", ...author, approve: true })).toBe("ended");
  });
});

describe("ChannelPromptBroker approval answerers and scopes", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function begin(h: Harness, approverUserIds?: string[]) {
    return h.broker.beginTurn({
      agentId: "a1",
      ...author,
      surface: h.surface,
      ...(approverUserIds ? { approverUserIds } : {}),
    });
  }
  const decideAs = (
    h: Harness,
    userId: string,
    over: { approve?: boolean; scope?: "once" | "session" | "always" } = {},
  ) =>
    h.broker.decide({
      token: h.approval[0]!.token,
      platform: "telegram",
      userId,
      approve: over.approve ?? true,
      ...(over.scope ? { scope: over.scope } : {}),
    });

  it("lets only the requester answer by default", async () => {
    const h = harness();
    begin(h);
    const status = h.broker.requestApproval({ agentId: "a1", title: "t", detail: "d" });
    await vi.advanceTimersByTimeAsync(0);
    expect(decideAs(h, "u2")).toBe("wrong_author");
    expect(h.broker.isLive(h.approval[0]!.token)).toBe(true);
    expect(decideAs(h, "u1")).toBe("accepted");
    expect(await status).toBe("approved");
  });

  it("lets a configured approver answer, but never answer a code prompt", async () => {
    const h = harness();
    begin(h, ["u2"]);
    const status = h.broker.requestApproval({ agentId: "a1", title: "t", detail: "d" });
    await vi.advanceTimersByTimeAsync(0);
    expect(decideAs(h, "u3")).toBe("wrong_author");
    expect(decideAs(h, "u2", { approve: false })).toBe("accepted");
    expect(await status).toBe("denied");
    const code = h.broker.requestCode({ agentId: "a1", label: "x", consume: async () => true });
    await vi.advanceTimersByTimeAsync(0);
    expect(
      await h.broker.submitCode({
        token: h.code[0]!.token,
        platform: "telegram",
        userId: "u2",
        code: "123456",
      }),
    ).toBe("wrong_author");
    h.broker.endAgent("a1");
    expect(await code).toBe("cancelled");
  });

  it("offers once always, session and always only when the provider did, and refuses others", async () => {
    const h = harness();
    begin(h);
    const status = h.broker.requestApproval({
      agentId: "a1",
      title: "t",
      detail: "d",
      scopes: ["session"],
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.approval[0]!.scopes).toEqual(["once", "session"]);
    expect(decideAs(h, "u1", { scope: "always" })).toBe("scope_unavailable");
    expect(h.broker.isLive(h.approval[0]!.token)).toBe(true);
    expect(decideAs(h, "u1", { scope: "session" })).toBe("accepted");
    expect(await status).toBe("approved_session");
  });

  // Approvers only: a requesting peer bot is not implicitly an approver.
  it("never lets a peer bot approve its own turn, though it may deny it", async () => {
    const h = harness();
    h.broker.beginTurn({ agentId: "a1", ...author, surface: h.surface, requesterIsBot: true });
    const status = h.broker.requestApproval({
      agentId: "a1",
      title: "t",
      detail: "d",
      scopes: ["session"],
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(decideAs(h, "u1")).toBe("wrong_author");
    expect(decideAs(h, "u1", { scope: "session" })).toBe("wrong_author");
    expect(h.broker.isLive(h.approval[0]!.token)).toBe(true);
    expect(decideAs(h, "u1", { approve: false })).toBe("accepted");
    expect(await status).toBe("denied");
  });

  it("lets a listed approver answer a peer bot's turn", async () => {
    const h = harness();
    h.broker.beginTurn({
      agentId: "a1",
      ...author,
      surface: h.surface,
      requesterIsBot: true,
      approverUserIds: ["u2"],
    });
    const status = h.broker.requestApproval({ agentId: "a1", title: "t", detail: "d" });
    await vi.advanceTimersByTimeAsync(0);
    expect(decideAs(h, "u1")).toBe("wrong_author");
    expect(decideAs(h, "u2")).toBe("accepted");
    expect(await status).toBe("approved");
  });

  it("withdraws a card whose request was settled elsewhere", async () => {
    const h = harness();
    begin(h);
    let pending = true;
    const status = h.broker.requestApproval({
      agentId: "a1",
      title: "t",
      detail: "d",
      stillPending: () => pending,
    });
    await vi.advanceTimersByTimeAsync(0);
    const token = h.approval[0]!.token;
    pending = false;
    await vi.advanceTimersByTimeAsync(1_100);
    expect(await status).toBe("unavailable");
    expect(h.withdrawn).toEqual([{ token, reason: "ended" }]);
    expect(decideAs(h, "u1")).toBe("ended");
  });
});

describe("ChannelPromptBroker deny-only cards and settling", () => {
  it("makes a card whose detail was cut deny-only and refuses an approval of it", async () => {
    const settled: Array<{ kind: string; status: string }> = [];
    const h = harness({
      withdraw: async (_token, _reason, outcome) => void settled.push(outcome!),
    });
    h.broker.beginTurn({ agentId: "a1", ...author, surface: h.surface });
    const status = h.broker.requestApproval({
      agentId: "a1",
      title: "Run",
      detail: "x".repeat(601),
    });
    await Promise.resolve();
    const request = h.approval[0]!;
    expect(request.denyOnly).toBe(true);
    expect(request.detail).toHaveLength(600);
    expect(h.broker.decide({ token: request.token, ...author, approve: true })).toBe(
      "scope_unavailable",
    );
    expect(h.broker.decide({ token: request.token, ...author, approve: false })).toBe("accepted");
    expect(await status).toBe("denied");
    expect(settled).toEqual([{ kind: "approval", status: "denied" }]);
  });

  it("honours a caller's deny-only request and points to Amble on the card", async () => {
    const h = harness();
    h.broker.beginTurn({ agentId: "a1", ...author, surface: h.surface });
    const status = h.broker.requestApproval({
      agentId: "a1",
      title: "Run",
      detail: "cat > notes.txt",
      scopes: ["always"],
      denyOnly: true,
    });
    await Promise.resolve();
    const card = h.approval[0]!;
    expect(card.denyOnly).toBe(true);
    expect(card.scopes).toEqual(["once"]);
    expect(card.detail).toBe(`cat > notes.txt\n\n${APPROVAL_IN_AMBLE_NOTE}`);
    for (const scope of ["once", "always"] as const)
      expect(h.broker.decide({ token: card.token, ...author, approve: true, scope })).toBe(
        "scope_unavailable",
      );
    expect(h.broker.decide({ token: card.token, ...author, approve: false })).toBe("accepted");
    expect(await status).toBe("denied");
  });

  it.each([
    [false, true],
    [true, undefined],
  ])("when the platform shows the whole text: %s, deny-only is %s", async (shows, denyOnly) => {
    const h = harness({ showsWhole: () => shows });
    h.broker.beginTurn({ agentId: "a1", ...author, surface: h.surface });
    void h.broker.requestApproval({ agentId: "a1", title: "Run", detail: "ls" });
    await Promise.resolve();
    expect(h.approval[0]!.denyOnly).toBe(denyOnly);
  });

  it("leaves a card that fits as a normal card", async () => {
    const h = harness();
    h.broker.beginTurn({ agentId: "a1", ...author, surface: h.surface });
    void h.broker.requestApproval({ agentId: "a1", title: "Run", detail: "ls" });
    await Promise.resolve();
    expect(h.approval[0]!.denyOnly).toBeUndefined();
  });
});

describe("ChannelPromptBroker long approval details", () => {
  const flush = async () => {
    for (let index = 0; index < 50; index += 1) await Promise.resolve();
  };
  it("sends every part in order before the card, then offers approve", async () => {
    const h = textHarness();
    h.broker.beginTurn({ agentId: "a1", ...author, surface: h.surface });
    const detail = Array.from({ length: 80 }, (_, index) => `line ${index}`).join("\n");
    const status = h.broker.requestApproval({ agentId: "a1", title: "Run", detail });
    await flush();
    expect(h.order.at(-1)).toBe("card");
    expect(h.parts.join("\n")).toContain("line 0");
    expect(h.parts.join("\n")).toContain("line 79");
    expect(h.parts.every((part) => part.length <= 1_500)).toBe(true);
    const card = h.approval[0]!;
    expect(card.denyOnly).toBeUndefined();
    expect(h.broker.decide({ token: card.token, ...author, approve: true })).toBe("accepted");
    expect(await status).toBe("approved");
  });

  it("keeps the card deny-only when a part fails to send", async () => {
    const codes: string[] = [];
    const h = textHarness({ failPart: 2, codes });
    h.broker.beginTurn({ agentId: "a1", ...author, surface: h.surface });
    const status = h.broker.requestApproval({
      agentId: "a1",
      title: "Run",
      detail: "x".repeat(3_500),
    });
    await flush();
    const card = h.approval[0]!;
    expect(card.denyOnly).toBe(true);
    expect(h.broker.decide({ token: card.token, ...author, approve: true })).toBe(
      "scope_unavailable",
    );
    expect(codes).toContain("CHANNEL_CODE_APPROVAL_DETAIL_FAILED");
    expect(h.broker.decide({ token: card.token, ...author, approve: false })).toBe("accepted");
    expect(await status).toBe("denied");
  });

  it("warns and still offers approve when the request exceeds the bounded send", async () => {
    const h = textHarness();
    h.broker.beginTurn({ agentId: "a1", ...author, surface: h.surface });
    const status = h.broker.requestApproval({
      agentId: "a1",
      title: "Run",
      detail: "y".repeat(13_000),
    });
    await flush();
    const card = h.approval[0]!;
    expect(card.denyOnly).toBeUndefined();
    expect(card.detail).toContain("not shown here");
    expect(card.detail).toContain("Amble");
    expect(h.parts.at(-1)).toContain("not shown here");
    expect(h.broker.decide({ token: card.token, ...author, approve: true })).toBe("accepted");
    expect(await status).toBe("approved");
  });

  it("still refuses an answer from someone other than the author", async () => {
    const h = textHarness();
    h.broker.beginTurn({ agentId: "a1", ...author, surface: h.surface });
    void h.broker.requestApproval({ agentId: "a1", title: "Run", detail: "z".repeat(2_000) });
    await flush();
    const card = h.approval[0]!;
    expect(
      h.broker.decide({ token: card.token, platform: "telegram", userId: "u2", approve: true }),
    ).toBe("wrong_author");
    expect(h.broker.isLive(card.token)).toBe(true);
  });
});
