import { describe, expect, it } from "vitest";
import { botsAskLogResources } from "@/i18n/resources/bots-ask-log";
import { answerApplies, describeAnswerFilters, modelChoiceId } from "./ask-model";

describe("a question's filters in words", () => {
  it("names every filter in a stable order, each with a string", () => {
    const parts = describeAnswerFilters(
      { until: 20, since: 10, phase: "failed", unattended: true, kind: "schedule", botId: "b" },
      "Research",
    );
    expect(parts.map((part) => part.key)).toEqual([
      "bot",
      "startedBy",
      "automated",
      "failedRows",
      "since",
      "until",
    ]);
    expect(parts[0]!.name).toBe("Research");
    expect(parts[1]!.kindLabel).toBe("Schedule");
    for (const part of parts) expect(botsAskLogResources.en[part.key]).toBeTruthy();
  });

  it("shows false and started filters too, and the id when no name is known", () => {
    expect(
      describeAnswerFilters({ unattended: false, phase: "started", botId: "b" }, null),
    ).toEqual([{ key: "bot", name: "b" }, { key: "yours" }, { key: "startedRows" }]);
    expect(describeAnswerFilters({}, null)).toEqual([]);
  });

  it("applies yes and partly, never no", () => {
    const answer = { type: "answer", unanswered: null, filters: {}, botName: null } as const;
    expect(answerApplies({ ...answer, answerable: "yes" })).toBe(true);
    expect(answerApplies({ ...answer, answerable: "partly" })).toBe(true);
    expect(answerApplies({ ...answer, answerable: "no" })).toBe(false);
  });

  it("tells models of different providers apart", () => {
    expect(modelChoiceId({ provider: "a", model: "m" })).not.toBe(
      modelChoiceId({ provider: "b", model: "m" }),
    );
  });
});
