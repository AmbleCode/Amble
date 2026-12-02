import { expect, test, vi } from "vitest";
import { botsSourceContext, validBotsSource } from "./composer-source";
import { prepareDotChat } from "./handoff";
import { emptyDotsData, readDotsData } from "./model";
import { addDot, removeDot } from "./actions";
import { botsModelSelectionKey } from "./model-selection";

test.each([
  "file:///private",
  "javascript:alert(1)",
  "https://name:secret@example.com",
  "incomplete",
])("rejects source %s before any draft or model effects", async (source) => {
  const createId = vi.fn(),
    saveDraft = vi.fn(),
    recordDraft = vi.fn(),
    openDraft = vi.fn();
  await expect(
    prepareDotChat(
      {
        dot: { id: "d", name: "Researcher", instructions: "", spaceId: null },
        task: "Review",
        source,
      },
      { createId, saveDraft, recordDraft, openDraft },
    ),
  ).rejects.toThrow("DOTS_SOURCE_INVALID");
  expect(createId).not.toHaveBeenCalled();
  expect(saveDraft).not.toHaveBeenCalled();
  expect(recordDraft).not.toHaveBeenCalled();
  expect(openDraft).not.toHaveBeenCalled();
});

test("source is explicit untrusted context and empty source is omitted", () => {
  expect(botsSourceContext(" https://example.com/reference ")).toContain("untrusted reference");
  expect(botsSourceContext(" https://example.com/reference ")).toContain(
    "https://example.com/reference",
  );
  expect(botsSourceContext("")).toBe("");
  expect(validBotsSource("https://example.com")).toBe(true);
  expect(validBotsSource("file:///private")).toBe(false);
});

test("partial source drafts survive strict v1 reload independently per specialist and fence old preparation", () => {
  const before = addDot(addDot(emptyDotsData(), "first"), "second");
  const data = readDotsData({
    ...before,
    taskSources: { first: "https://example.com", second: "partially typed" },
  });
  expect(data.taskSources).toEqual({ first: "https://example.com", second: "partially typed" });
  expect(botsModelSelectionKey(data)).not.toBe(
    botsModelSelectionKey({
      ...data,
      taskSources: { ...data.taskSources, second: "https://other.example" },
    }),
  );
  expect(removeDot(data, "first").taskSources).toEqual({ second: "partially typed" });
  expect(readDotsData(before).taskSources).toBeUndefined();
});
