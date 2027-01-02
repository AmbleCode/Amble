import { afterEach, describe, expect, test } from "vitest";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
import type { BotsAutoReviewModel, ReviewModel } from "./contracts.js";
import { evidenceFrom, type TimelineEvidenceRow } from "./evidence.js";
import { createMessageCheck, parseMessageReply } from "./message.js";
import { createBotsAutoReview } from "./service.js";

const MODEL: ReviewModel = { provider: "local", model: "reviewer", label: "Local · Reviewer" };
const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((directory) => removeTempDir(directory)));
});

async function setup(answer: string | Error | "never", options: { rules?: string[] } = {}) {
  const directory = await createTempDir("amble-second-check-", { cleanup: "manual" });
  dirs.push(directory);
  const prompts: string[] = [];
  const model: BotsAutoReviewModel = {
    async complete(input) {
      prompts.push(input.user);
      if (answer === "never") return new Promise<string>(() => {});
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
  const service = createBotsAutoReview({
    directory,
    models: async () => [MODEL],
    model,
    decideTimeoutMs: 20,
  });
  const rows: TimelineEvidenceRow[] = [];
  const check = createMessageCheck({
    reviewer: service,
    doNotWantToHear: async () => options.rules ?? ["sports scores"],
    mutedTopics: async () => [],
    timeline: async () => rows,
  });
  const turnOn = () =>
    service.enable({
      provider: MODEL.provider,
      model: MODEL.model,
      guidance: null,
      acknowledgement: "ok",
    });
  const targets = (change: object) =>
    service.saveTargets({ actions: true, nudges: true, looks: true, sources: false, ...change });
  const run = () => check.check({ agentId: "a", kind: "nudge", message: "The match", at: 5_000 });
  return { service, check, prompts, rows, turnOn, targets, run };
}

const toolRow = (name: string, callId: string, text: string, at = 1_000): TimelineEvidenceRow => ({
  timestamp: new Date(at).toISOString(),
  item: {
    type: "tool_call",
    callId,
    name,
    status: "completed",
    error: null,
    detail: { type: "plain_text", text },
  },
});

describe("second model message check", () => {
  test("only Bot actions are reviewed until the Owner picks more", async () => {
    const { service, check, prompts, turnOn, run } = await setup("HOLD: muted");
    expect(await service.targets()).toEqual({
      actions: true,
      nudges: false,
      looks: false,
      sources: false,
    });
    await turnOn();
    expect(await check.covers("nudge")).toBe(false);
    expect(await run()).toEqual({ status: "pass" });
    expect(prompts).toEqual([]);
  });

  test("holds with the reason, or lets the message through", async () => {
    const held = await setup("HOLD: you muted sports");
    await held.turnOn();
    await held.targets({});
    expect(await held.run()).toEqual({ status: "held", reason: "you muted sports" });

    const sent = await setup("SEND");
    await sent.turnOn();
    await sent.targets({});
    expect(await sent.run()).toEqual({ status: "pass" });
  });

  test("no model, a failure, a timeout or an unclear answer is unchecked", async () => {
    const off = await setup("SEND");
    await off.targets({});
    expect(await off.run()).toEqual({ status: "unchecked" });
    for (const answer of [new Error("down"), "never" as const, "Looks fine to me"]) {
      const broken = await setup(answer);
      await broken.turnOn();
      await broken.targets({});
      expect(await broken.run()).toEqual({ status: "unchecked" });
    }
  });

  test("turning Bot actions off leaves actions to the Owner", async () => {
    const { service, prompts, turnOn, targets } = await setup("APPROVE");
    await turnOn();
    await targets({ actions: false });
    const answer = await service.review({
      botId: "a",
      surface: "computer",
      kind: "other",
      verb: "click",
      target: "example.com",
      summary: "Click Save",
      ownerRequest: null,
      element: null,
      digest: "a".repeat(64),
      ownerCanAnswer: true,
    });
    expect(answer).toMatchObject({ verdict: "escalate", code: "BOT_AUTOREVIEW_DISABLED" });
    expect(prompts).toEqual([]);
  });

  test("sources go to the model; with none the message is not reported as checked", async () => {
    const { prompts, rows, turnOn, targets, run } = await setup("SEND");
    await turnOn();
    await targets({ sources: true });
    expect(await run()).toEqual({ status: "unchecked" });
    rows.push(toolRow("web_fetch", "1", "Rovers won 2-1"));
    expect(await run()).toEqual({ status: "pass" });
    expect(prompts.at(-1)).toContain("Rovers won 2-1");
  });

  test("evidence is what was read since the Bot was last written to, not its own note", () => {
    const rows: TimelineEvidenceRow[] = [
      toolRow("read", "old", "yesterday"),
      { timestamp: new Date(1_000).toISOString(), item: { type: "user_message", text: "look" } },
      toolRow("read", "new", "today"),
      toolRow("mcp__amble__send_nudge", "nudge", "my own claim"),
      toolRow("read", "later", "after the note", 9_000),
    ];
    const found = evidenceFrom(rows, 5_000);
    expect(found?.text).toContain("today");
    expect(found?.text).not.toMatch(/yesterday|my own claim|after the note/);
    expect(found?.cut).toBe(false);
    expect(evidenceFrom([toolRow("read", "big", "x".repeat(9_000))], 5_000)?.cut).toBe(true);
  });

  test("only a single SEND or HOLD line counts", () => {
    expect(parseMessageReply("send.")).toEqual({ status: "pass" });
    expect(parseMessageReply("HOLD")).toEqual({ status: "held", reason: "No reason given." });
    expect(parseMessageReply("I would SEND it")).toEqual({ status: "unchecked" });
    expect(parseMessageReply("")).toEqual({ status: "unchecked" });
  });
});
