import { expect, it } from "vitest";
import { prepareBotsResearchTask } from "./research-task";
it("preserves explicit query/source choices in an unsent bounded research task", () => {
  const task = prepareBotsResearchTask({
    question: "  Compare documented behavior  ",
    queries: "official docs\nrelease notes",
    urls: "https://example.org/a\nhttps://example.org/b",
  });
  expect(task).toContain('["official docs","release notes"]');
  expect(task).toContain('["https://example.org/a","https://example.org/b"]');
  expect(task).toContain("read_bot_public_sources");
  expect(task).toContain("unsent request");
});
it("rejects excess/invalid sources and queries instead of preparing an older valid selection", () => {
  for (const change of [
    { queries: "a\nb\nc\nd" },
    { urls: "https://u:p@example.org" },
    { urls: "file:///etc/passwd" },
    { urls: "invalid" },
    { urls: Array(6).fill("https://example.org").join("\n") },
  ]) {
    expect(() =>
      prepareBotsResearchTask({ question: "Question", queries: "", urls: "", ...change }),
    ).toThrow("SONG_RESEARCH_INVALID");
  }
});
