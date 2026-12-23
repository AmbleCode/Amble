import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { createBotsAutoReview } from "./service.js";
import type { BotsAutoReviewModel, ReviewModel } from "./contracts.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const MODEL: ReviewModel = { provider: "local", model: "reviewer", label: "Local · Reviewer" };
const dirs: string[] = [];
const temp = async () => {
  const directory = await createTempDir("amble-auto-review-", { cleanup: "manual" });
  dirs.push(directory);
  return directory;
};
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((directory) => removeTempDir(directory)));
});

function modelOf(answer: string | Error, calls: string[] = []): BotsAutoReviewModel {
  return {
    async complete(input) {
      calls.push(input.user);
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}

const input = {
  botId: "agent-1",
  surface: "computer" as const,
  kind: "other" as const,
  verb: "click",
  target: "example.com",
  summary: "Click Save",
  ownerRequest: null,
  element: { name: "Save", role: "button" },
  digest: "a".repeat(64),
  ownerCanAnswer: true,
};

async function serviceAt(directory: string, model?: BotsAutoReviewModel) {
  return createBotsAutoReview({
    directory,
    models: async () => [MODEL],
    ...(model ? { model } : {}),
    now: () => 1_000,
  });
}

describe("auto-review defaults", () => {
  test("a fresh host is manual and no reviewer call is made", async () => {
    const directory = await temp();
    const calls: string[] = [];
    const service = await serviceAt(directory, modelOf("APPROVE", calls));
    const status = await service.status();
    expect(status.mode).toBe("manual");
    expect(status.enabled).toBe(false);
    expect(status.setting).toBeNull();
    const answer = await service.review(input);
    expect(answer).toMatchObject({ verdict: "escalate", code: "BOT_AUTOREVIEW_DISABLED" });
    expect(calls).toEqual([]);
  });

  test("a previous-release settings file reads as manual", async () => {
    const directory = await temp();
    await writeFile(
      path.join(directory, "settings.json"),
      JSON.stringify({
        version: 1,
        bots: { "agent-1": { maxPerHour: 3, maxPerDay: 9, enabledAt: 1 } },
      }),
    );
    const service = await serviceAt(directory, modelOf("APPROVE"));
    expect(await service.status()).toMatchObject({ mode: "manual", enabled: false });
    expect((await service.review(input)).verdict).toBe("escalate");
  });

  test("an unreadable or invalid settings file reads as manual", async () => {
    const directory = await temp();
    await writeFile(path.join(directory, "settings.json"), "{not json");
    const service = await serviceAt(directory, modelOf("APPROVE"));
    expect(await service.status()).toMatchObject({ mode: "manual", enabled: false });
  });

  test("a settings path that is not a regular file reads as manual", async () => {
    const directory = await temp();
    await mkdir(path.join(directory, "settings.json"));
    const service = await serviceAt(directory, modelOf("APPROVE"));
    expect(await service.status()).toMatchObject({ mode: "manual", enabled: false });
  });
});

describe("verdicts", () => {
  test("approve records the decision before it returns and only for this action", async () => {
    const directory = await temp();
    const service = await serviceAt(directory, modelOf("APPROVE"));
    await service.enable({
      provider: MODEL.provider,
      model: MODEL.model,
      guidance: null,
      acknowledgement: "I understand.",
    });
    const answer = await service.review(input);
    expect(answer).toMatchObject({ verdict: "approve", code: null });
    expect(answer.decisionId).not.toBeNull();
    const snapshot = await service.status();
    expect(snapshot.recent[0]).toMatchObject({
      event: "allow",
      kind: "other",
      digest: input.digest,
    });
  });

  test("deny is recorded and the third consecutive denial adds the circuit breaker", async () => {
    const directory = await temp();
    const service = await serviceAt(directory, modelOf("DENY"));
    await service.enable({
      provider: MODEL.provider,
      model: MODEL.model,
      guidance: null,
      acknowledgement: "I understand.",
    });
    const first = await service.review(input);
    expect(first).toMatchObject({ verdict: "deny", code: null });
    expect(first.reason).toContain("genuinely dangerous");
    expect(first.reason).not.toContain("CIRCUIT BREAKER");
    await service.review(input);
    const third = await service.review(input);
    expect(third.verdict).toBe("deny");
    expect(third.reason).toContain("CIRCUIT BREAKER");
    expect(third.reason).toContain("3 consecutive actions");
  });

  test("a denial with no reachable Owner is a coded refusal", async () => {
    const directory = await temp();
    const service = await serviceAt(directory, modelOf("DENY"));
    await service.enable({
      provider: MODEL.provider,
      model: MODEL.model,
      guidance: null,
      acknowledgement: "I understand.",
    });
    const answer = await service.review({ ...input, ownerCanAnswer: false });
    expect(answer).toMatchObject({ verdict: "deny", code: "BOT_AUTOREVIEW_DENIED" });
  });

  test("escalate, an unknown word and a failed call all leave the ask", async () => {
    for (const reply of ["ESCALATE", "MAYBE", ""]) {
      const directory = await temp();
      const service = await serviceAt(directory, modelOf(reply));
      await service.enable({
        provider: MODEL.provider,
        model: MODEL.model,
        guidance: null,
        acknowledgement: "I understand.",
      });
      const answer = await service.review(input);
      expect(answer.verdict).toBe("escalate");
      const expected: Record<string, string> = {
        "": "EMPTY",
        MAYBE: "INVALID_SHAPE",
        ESCALATE: "BOT_AUTOREVIEW_ESCALATED",
      };
      expect(answer.code).toBe(expected[reply]);
    }
    const directory = await temp();
    const service = await serviceAt(directory, modelOf(new Error("provider down")));
    await service.enable({
      provider: MODEL.provider,
      model: MODEL.model,
      guidance: null,
      acknowledgement: "I understand.",
    });
    expect((await service.review(input)).code).toBe("UNAVAILABLE");
  });

  test("an always-ask kind never reaches the reviewer", async () => {
    const directory = await temp();
    const calls: string[] = [];
    const service = await serviceAt(directory, modelOf("APPROVE", calls));
    await service.enable({
      provider: MODEL.provider,
      model: MODEL.model,
      guidance: null,
      acknowledgement: "I understand.",
    });
    for (const kind of ["pay", "delete", "send", "share", "post", "credential_change"] as const) {
      const answer = await service.review({ ...input, kind });
      expect(answer, kind).toMatchObject({
        verdict: "escalate",
        code: "BOT_ACTION_KIND_ASK_REQUIRED",
      });
    }
    expect(calls).toEqual([]);
  });

  test("enabling records the acknowledgement before the setting takes effect", async () => {
    const directory = await temp();
    const service = await serviceAt(directory, modelOf("APPROVE"));
    await service.enable({
      provider: MODEL.provider,
      model: MODEL.model,
      guidance: null,
      acknowledgement: "I understand the reviewer may answer without me.",
    });
    const status = await service.status();
    const enabled = status.recent.find((entry) => entry.event === "enabled");
    expect(enabled?.reason).toBe("I understand the reviewer may answer without me.");
    expect(status.mode).toBe("smart");
  });

  test("a reviewer that never answers escalates on the call bound", async () => {
    const directory = await temp();
    const service = createBotsAutoReview({
      directory,
      models: async () => [MODEL],
      model: { complete: () => new Promise<string>(() => undefined) },
      decideTimeoutMs: 20,
      now: () => 1_000,
    });
    await service.enable({
      provider: MODEL.provider,
      model: MODEL.model,
      guidance: null,
      acknowledgement: "I understand.",
    });
    expect(await service.review(input)).toMatchObject({ verdict: "escalate", code: "TIMEOUT" });
  });

  test("a decision log that cannot be written asks instead of approving", async () => {
    const directory = await temp();
    const service = await serviceAt(directory, modelOf("APPROVE"));
    await service.enable({
      provider: MODEL.provider,
      model: MODEL.model,
      guidance: null,
      acknowledgement: "I understand.",
    });
    await rm(path.join(directory, "decisions.log"), { force: true });
    await mkdir(path.join(directory, "decisions.log"));
    const answer = await service.review(input);
    expect(answer).toMatchObject({
      verdict: "escalate",
      code: "BOT_AUTOREVIEW_RECORD_FAILED",
    });
  });
});
