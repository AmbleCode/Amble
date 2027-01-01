import { describe, expect, it, vi } from "vitest";
import {
  BOT_HANDOFF_ATTACHMENT_MAX_BYTES,
  BOT_HANDOFF_MAX_ATTACHMENTS,
  BotHandoffChain,
  BotHandoffError,
  BotHandoffRequestSchema,
  BotHandoffService,
  decodeBotHandoffAttachments,
  evaluateBotHandoff,
  parseBotHandoffMaxDepth,
  type BotHandoffPolicy,
  type BotHandoffPorts,
} from "./index.js";

const policy = (over: Partial<BotHandoffPolicy> = {}): BotHandoffPolicy => ({
  allowedTargetAgentIds: new Set(["bot-b"]),
  maxDepth: 2,
  maxPerRun: 3,
  ...over,
});

describe("evaluateBotHandoff", () => {
  const state = { depth: 0, handoffsInRun: 0 };
  it("allows an approved target and increments depth", () => {
    expect(evaluateBotHandoff(policy(), state, "bot-a", "bot-b")).toEqual({
      type: "allow",
      depth: 1,
    });
  });
  it("maxDepth 0 disables", () => {
    expect(evaluateBotHandoff(policy({ maxDepth: 0 }), state, "bot-a", "bot-b")).toEqual({
      type: "refuse",
      code: "BOT_HANDOFF_DISABLED",
    });
  });
  it("refuses self, unlisted target, depth and run cap", () => {
    expect(evaluateBotHandoff(policy(), state, "bot-b", "bot-b")).toMatchObject({
      code: "BOT_HANDOFF_SELF",
    });
    expect(evaluateBotHandoff(policy(), state, "bot-a", "bot-z")).toMatchObject({
      code: "BOT_HANDOFF_TARGET_NOT_ALLOWED",
    });
    expect(
      evaluateBotHandoff(policy(), { depth: 2, handoffsInRun: 0 }, "a", "bot-b"),
    ).toMatchObject({ code: "BOT_HANDOFF_DEPTH_EXCEEDED" });
    expect(
      evaluateBotHandoff(policy(), { depth: 0, handoffsInRun: 3 }, "a", "bot-b"),
    ).toMatchObject({ code: "BOT_HANDOFF_RUN_CAP_EXCEEDED" });
  });
  it("refuses a handoff back to the bot that asked, and allows a third bot", () => {
    const asked = { depth: 1, handoffsInRun: 0, askedByAgentId: "bot-a" };
    const wide = policy({ maxDepth: 3, allowedTargetAgentIds: new Set(["bot-a", "bot-c"]) });
    expect(evaluateBotHandoff(wide, asked, "bot-b", "bot-a")).toEqual({
      type: "refuse",
      code: "BOT_HANDOFF_REPLY_TO_ASKER",
    });
    expect(evaluateBotHandoff(wide, asked, "bot-b", "bot-c")).toEqual({
      type: "allow",
      depth: 2,
    });
  });
  it("a root bot has no asker, so it may address any approved target", () => {
    const wide = policy({ allowedTargetAgentIds: new Set(["bot-a"]) });
    expect(evaluateBotHandoff(wide, { depth: 0, handoffsInRun: 0 }, "bot-z", "bot-a")).toEqual({
      type: "allow",
      depth: 1,
    });
  });
  it("parses BOT_HANDOFF_MAX_DEPTH, treating 0 as valid and junk as fallback", () => {
    expect(parseBotHandoffMaxDepth("0", 2)).toBe(0);
    expect(parseBotHandoffMaxDepth("3", 2)).toBe(3);
    expect(parseBotHandoffMaxDepth("-1", 2)).toBe(2);
    expect(parseBotHandoffMaxDepth("1.5", 2)).toBe(2);
    expect(parseBotHandoffMaxDepth(undefined, 2)).toBe(2);
  });
});

describe("BotHandoffRequestSchema", () => {
  it("refuses oversize task instead of truncating, and unknown host-owned fields", () => {
    expect(
      BotHandoffRequestSchema.safeParse({ targetAgentId: "b", task: "x".repeat(4001) }).success,
    ).toBe(false);
    for (const extra of [{ replyTo: "c" }, { askerId: "a" }, { depth: 0 }]) {
      expect(
        BotHandoffRequestSchema.safeParse({ targetAgentId: "b", task: "t", ...extra }).success,
      ).toBe(false);
    }
  });

  it("accepts bounded inline attachments and refuses unknown fields or too many files", () => {
    const file = { fileName: "report.md", mimeType: "text/markdown", content: "# Report" };
    expect(
      BotHandoffRequestSchema.safeParse({ targetAgentId: "b", task: "t", attachments: [file] })
        .success,
    ).toBe(true);
    expect(
      BotHandoffRequestSchema.safeParse({
        targetAgentId: "b",
        task: "t",
        attachments: [{ ...file, path: "/etc/passwd" }],
      }).success,
    ).toBe(false);
    expect(
      BotHandoffRequestSchema.safeParse({
        targetAgentId: "b",
        task: "t",
        attachments: Array.from({ length: BOT_HANDOFF_MAX_ATTACHMENTS + 1 }, () => file),
      }).success,
    ).toBe(false);
  });
});

describe("decodeBotHandoffAttachments", () => {
  it("decodes text and base64 files without truncation", () => {
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(
      decodeBotHandoffAttachments([
        { fileName: "note.txt", mimeType: "TEXT/PLAIN", content: "hello" },
        {
          fileName: "shot.png",
          mimeType: "image/png",
          encoding: "base64",
          content: bytes.toString("base64"),
        },
      ]),
    ).toEqual([
      { fileName: "note.txt", mimeType: "text/plain", bytes: Buffer.from("hello") },
      { fileName: "shot.png", mimeType: "image/png", bytes },
    ]);
  });

  it("refuses unsupported types, bad base64, and files over the byte limits", () => {
    const bad = (input: Parameters<typeof decodeBotHandoffAttachments>[0]) =>
      expect(() => decodeBotHandoffAttachments(input)).toThrow("BOT_HANDOFF_ATTACHMENT_REJECTED");
    bad([{ fileName: "x.svg", mimeType: "image/svg+xml", content: "<svg/>" }]);
    bad([
      { fileName: "x.txt", mimeType: "text/plain", encoding: "base64", content: "not base64!" },
    ]);
    bad([
      {
        fileName: "big.txt",
        mimeType: "text/plain",
        content: "x".repeat(BOT_HANDOFF_ATTACHMENT_MAX_BYTES + 1),
      },
    ]);
    bad(
      Array.from({ length: BOT_HANDOFF_MAX_ATTACHMENTS }, (_, index) => ({
        fileName: `big-${index}.txt`,
        mimeType: "text/plain",
        content: "x".repeat(BOT_HANDOFF_ATTACHMENT_MAX_BYTES),
      })),
    );
  });
});

function ports(over: Partial<BotHandoffPorts> = {}): BotHandoffPorts {
  return {
    policy: () => policy(),
    authorize: vi.fn(async () => true),
    context: vi.fn(async () => ({
      depth: 0,
      handoffsInRun: 0,
      runId: "run-1",
      originConversationId: "conv-a",
    })),
    askerName: vi.fn(async () => "Bot A"),
    findAssignment: vi.fn(async () => null),
    deliver: vi.fn(async () => ({ assignmentId: "asg-1", conversationId: "conv-b" })),
    recordHop: vi.fn(async () => undefined),
    announce: vi.fn(async () => undefined),
    ...over,
  };
}

const request = { targetAgentId: "bot-b", task: "Summarize", expectedAnswerShape: "3 bullets" };

describe("hand-off limits set aside", () => {
  it("ignores depth, run, exchange and reply-to-asker limits, but not turned off", async () => {
    const chain = { admit: vi.fn() };
    const context = vi.fn(async () => ({
      depth: 9,
      handoffsInRun: 99,
      runId: "run-1",
      originConversationId: "conv-a",
      askedByAgentId: "bot-b",
    }));
    const p = ports({ context, chain, unlimited: async () => true });
    await expect(new BotHandoffService(p).handoff("bot-a", request)).resolves.toMatchObject({
      outcome: "handed_off",
    });
    expect(chain.admit).not.toHaveBeenCalled();
    const off = ports({ unlimited: async () => true, policy: () => policy({ maxDepth: 0 }) });
    await expect(new BotHandoffService(off).handoff("bot-a", request)).rejects.toMatchObject({
      code: "BOT_HANDOFF_DISABLED",
    });
  });
});

describe("BotHandoffService", () => {
  it("delivers with a host-stamped envelope; reply lands in the addressed bot's conversation", async () => {
    const p = ports();
    const result = await new BotHandoffService(p).handoff("bot-a", request);
    expect(result).toEqual({
      outcome: "handed_off",
      depth: 1,
      delivery: { assignmentId: "asg-1", replyConversationId: "conv-b", reused: false },
    });
    expect(p.deliver).toHaveBeenCalledWith(
      "bot-b",
      expect.objectContaining({
        askerAgentId: "bot-a",
        askerName: "Bot A",
        depth: 1,
        runId: "run-1",
      }),
      null,
    );
    expect(p.recordHop).toHaveBeenCalledWith("run-1");
  });

  it("delivers decoded attachments in the host-stamped envelope", async () => {
    const p = ports();
    await new BotHandoffService(p).handoff("bot-a", {
      ...request,
      attachments: [
        { fileName: "draft.md", mimeType: "text/markdown", content: "# Draft" },
        {
          fileName: "shot.png",
          mimeType: "image/png",
          encoding: "base64",
          content: Buffer.from("png").toString("base64"),
        },
      ],
    });
    expect(p.deliver).toHaveBeenCalledWith(
      "bot-b",
      expect.objectContaining({
        attachments: [
          { fileName: "draft.md", mimeType: "text/markdown", bytes: Buffer.from("# Draft") },
          { fileName: "shot.png", mimeType: "image/png", bytes: Buffer.from("png") },
        ],
      }),
      null,
    );
  });

  it("refuses rejected attachments before reserving the chain or delivering", async () => {
    const chain = { admit: vi.fn(() => ({ type: "allow" as const, release: () => undefined })) };
    const p = ports({ chain });
    await expect(
      new BotHandoffService(p).handoff("bot-a", {
        ...request,
        attachments: [{ fileName: "svg", mimeType: "image/svg+xml", content: "<svg/>" }],
      }),
    ).rejects.toMatchObject({ code: "BOT_HANDOFF_ATTACHMENT_REJECTED" });
    expect(chain.admit).not.toHaveBeenCalled();
    expect(p.deliver).not.toHaveBeenCalled();
    expect(p.announce).toHaveBeenCalledWith("conv-a", expect.stringContaining("attachments"));
  });

  it("removes an echoed memory block from the task before delivery", async () => {
    const p = ports();
    await new BotHandoffService(p).handoff("bot-a", {
      ...request,
      task: "Summarize <memory-context>\nprivate fact\n</memory-context>",
      constraints: "<memory-context>only memory</memory-context>",
    });
    expect(p.deliver).toHaveBeenCalledWith(
      "bot-b",
      expect.objectContaining({ task: "Summarize", constraints: undefined }),
      null,
    );
  });

  it("delivers nothing when the task was only memory", async () => {
    const p = ports();
    await expect(
      new BotHandoffService(p).handoff("bot-a", { ...request, task: "<memory-context>x" }),
    ).rejects.toMatchObject({ code: "BOT_HANDOFF_DELIVERY_FAILED" });
    expect(p.deliver).not.toHaveBeenCalled();
  });

  it("reuses an existing assignment for follow-ups", async () => {
    const existing = { assignmentId: "asg-1", conversationId: "conv-b" };
    const p = ports({ findAssignment: vi.fn(async () => existing) });
    const result = await new BotHandoffService(p).handoff("bot-a", request);
    expect(result.delivery.reused).toBe(true);
    expect(p.deliver).toHaveBeenCalledWith("bot-b", expect.anything(), existing);
  });

  it("refuses with a typed error, announces in the origin conversation, and delivers nothing", async () => {
    const p = ports({ policy: () => policy({ maxDepth: 0 }) });
    await expect(new BotHandoffService(p).handoff("bot-a", request)).rejects.toMatchObject({
      code: "BOT_HANDOFF_DISABLED",
    });
    expect(p.announce).toHaveBeenCalledWith("conv-a", expect.stringContaining("refused"));
    expect(p.deliver).not.toHaveBeenCalled();
    expect(p.recordHop).not.toHaveBeenCalled();
  });

  it("announces a failed hop, does not count it, and surfaces a typed error", async () => {
    const p = ports({
      deliver: vi.fn(async () => {
        throw new Error("offline");
      }),
    });
    await expect(new BotHandoffService(p).handoff("bot-a", request)).rejects.toMatchObject({
      code: "BOT_HANDOFF_DELIVERY_FAILED",
    });
    expect(p.announce).toHaveBeenCalledWith("conv-a", expect.stringContaining("failed"));
    expect(p.recordHop).not.toHaveBeenCalled();
  });

  it("denies without authority or context before evaluating policy", async () => {
    const denied = ports({ authorize: vi.fn(async () => false) });
    await expect(new BotHandoffService(denied).handoff("bot-a", request)).rejects.toBeInstanceOf(
      BotHandoffError,
    );
    expect(denied.deliver).not.toHaveBeenCalled();
    const noCtx = ports({ context: vi.fn(async () => null) });
    await expect(new BotHandoffService(noCtx).handoff("bot-a", request)).rejects.toMatchObject({
      code: "BOT_HANDOFF_DENIED",
    });
  });

  describe("exchange chain", () => {
    const chainOf = (maxHops: number) => new BotHandoffChain({ maxHops });

    it("refuses a hop past the chain cap, announces it, and delivers nothing", async () => {
      const p = ports({ chain: chainOf(1) });
      const service = new BotHandoffService(p);
      await service.handoff("bot-a", { ...request, task: "one" });
      await expect(service.handoff("bot-a", { ...request, task: "two" })).rejects.toMatchObject({
        code: "BOT_HANDOFF_CHAIN_EXCEEDED",
      });
      expect(p.announce).toHaveBeenCalledWith("conv-a", expect.stringContaining("Do not retry"));
      expect(p.deliver).toHaveBeenCalledTimes(1);
      expect(p.recordHop).toHaveBeenCalledTimes(1);
    });

    it("refuses an identical request in the same exchange", async () => {
      const p = ports({ chain: chainOf(5) });
      const service = new BotHandoffService(p);
      await service.handoff("bot-a", request);
      await expect(service.handoff("bot-a", request)).rejects.toMatchObject({
        code: "BOT_HANDOFF_DUPLICATE",
      });
      expect(p.deliver).toHaveBeenCalledTimes(1);
    });

    it("a failed delivery gives the hop back so a retry is allowed", async () => {
      let fail = true;
      const p = ports({
        chain: chainOf(1),
        deliver: vi.fn(async () => {
          if (fail) throw new Error("offline");
          return { assignmentId: "asg-1", conversationId: "conv-b" };
        }),
      });
      const service = new BotHandoffService(p);
      await expect(service.handoff("bot-a", request)).rejects.toMatchObject({
        code: "BOT_HANDOFF_DELIVERY_FAILED",
      });
      fail = false;
      await expect(service.handoff("bot-a", request)).resolves.toMatchObject({
        outcome: "handed_off",
      });
    });

    it("a policy refusal reserves nothing in the chain", async () => {
      const p = ports({ chain: chainOf(1), policy: () => policy({ maxDepth: 0 }) });
      const service = new BotHandoffService(p);
      await expect(service.handoff("bot-a", request)).rejects.toMatchObject({
        code: "BOT_HANDOFF_DISABLED",
      });
      p.policy = () => policy();
      await expect(service.handoff("bot-a", request)).resolves.toMatchObject({
        outcome: "handed_off",
      });
    });

    it("keys the chain by the root the context names, and by the caller when it names none", async () => {
      const chain = { admit: vi.fn(() => ({ type: "allow" as const, release: () => undefined })) };
      const rooted = ports({
        chain,
        context: vi.fn(async () => ({
          depth: 1,
          handoffsInRun: 0,
          runId: "run-b",
          originConversationId: "conv-b",
          rootAgentId: "bot-root",
        })),
      });
      await new BotHandoffService(rooted).handoff("bot-z", request);
      expect(chain.admit).toHaveBeenLastCalledWith("bot-root", "bot-b", "Summarize");
      await new BotHandoffService(ports({ chain })).handoff("bot-a", request);
      expect(chain.admit).toHaveBeenLastCalledWith("bot-a", "bot-b", "Summarize");
    });

    it("stamps the root on the envelope so the addressed bot's hops join the exchange", async () => {
      const p = ports({ chain: chainOf(5) });
      await new BotHandoffService(p).handoff("bot-a", request);
      expect(p.deliver).toHaveBeenCalledWith(
        "bot-b",
        expect.objectContaining({ rootAgentId: "bot-a" }),
        null,
      );
    });

    it("without a chain port only the per-run and depth limits apply", async () => {
      const p = ports();
      const service = new BotHandoffService(p);
      await service.handoff("bot-a", request);
      await expect(service.handoff("bot-a", request)).resolves.toMatchObject({
        outcome: "handed_off",
      });
    });
  });

  it("an announce failure does not mask the typed error", async () => {
    const p = ports({
      policy: () => policy({ maxDepth: 0 }),
      announce: vi.fn(async () => {
        throw new Error("x");
      }),
    });
    await expect(new BotHandoffService(p).handoff("bot-a", request)).rejects.toMatchObject({
      code: "BOT_HANDOFF_DISABLED",
    });
  });
});
