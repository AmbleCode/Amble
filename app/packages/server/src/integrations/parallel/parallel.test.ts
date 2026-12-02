import { expect, it, vi } from "vitest";
import { readParallelResearch } from "./index.js";
const input = {
  topic: "Public topic",
  queries: ["public topic facts"],
  urls: [],
  sessionId: "session",
};
const signal = new AbortController().signal;
it("uses actual web_search/web_fetch contracts, bounds deduplicated evidence and retains extraction failure", async () => {
  const call = vi.fn(async (tool: string) => {
    if (tool === "web_fetch") throw new Error("SECRET_REMOTE_ERROR");
    return {
      results: [
        {
          url: "https://example.org/source#fragment",
          title: "Source",
          excerpts: ["x".repeat(9000)],
        },
        { url: "https://example.org/source", excerpts: ["duplicate"] },
      ],
      warnings: ["SECRET_REMOTE_WARNING"],
    };
  });
  const result = await readParallelResearch(input, { call }, () => {}, signal);
  expect(call.mock.calls.map((row) => row[0])).toEqual(["web_search", "web_fetch"]);
  expect(result.sources).toHaveLength(1);
  expect(result.sources[0].text).toHaveLength(6000);
  expect(result.sources[0].url).toBe("https://example.org/source");
  expect(result.limitations).toHaveLength(2);
  expect(JSON.stringify(result)).not.toContain("SECRET_REMOTE");
});
it.each([
  "http://127.0.0.1/private",
  "http://localhost/private",
  "http://[::1]/private",
  "https://name:pass@example.org/",
])("refuses private/credentialed explicit URLs before calling search: %s", async (url) => {
  const call = vi.fn();
  await expect(
    readParallelResearch({ ...input, urls: [url] }, { call }, () => {}, signal),
  ).rejects.toThrow("SONG_RESEARCH_INVALID");
  expect(call).not.toHaveBeenCalled();
});
it("refuses malformed or empty search results instead of fabricating evidence", async () => {
  await expect(
    readParallelResearch(input, { call: async () => ({ unexpected: true }) }, () => {}, signal),
  ).rejects.toThrow("SONG_RESEARCH_SOURCE_FAILED");
  await expect(
    readParallelResearch(input, { call: async () => ({ results: [] }) }, () => {}, signal),
  ).rejects.toThrow("SONG_RESEARCH_NO_SOURCES");
});
it("accepts the pinned nullable title/warnings contract and reports discarded malformed rows as incomplete", async () => {
  const result = await readParallelResearch(
    input,
    {
      call: async () => ({
        results: [
          { url: "https://example.org/source", title: null, excerpts: ["Actual excerpt"] },
          { url: "file:///private", excerpts: ["not a public source"] },
          { url: "https://example.org/empty", excerpts: [] },
        ],
        warnings: null,
      }),
    },
    () => {},
    signal,
  );
  expect(result.sources).toEqual([
    { url: "https://example.org/source", title: "example.org", text: "Actual excerpt" },
  ]);
  expect(result.limitations).toHaveLength(2);
});
