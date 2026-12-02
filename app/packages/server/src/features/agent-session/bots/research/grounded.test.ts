import { expect, it, vi } from "vitest";
import { runBotsGroundedResearch, type BotsGroundedResearchPorts } from "./index.js";

function fixture() {
  let allowed = true;
  const readPage = vi.fn(async (url: string) => ({
    requestedUrl: url,
    url,
    title: "Docs",
    text: "Grounded evidence",
    capturedAt: 1,
    limitations: [],
  }));
  const search = vi.fn(async () =>
    Array.from({ length: 9 }, (_row, index) => ({
      url: `https://example.com/${Math.floor(index / 2)}#duplicate`,
    })),
  );
  const ground = vi.fn(
    async (_input: Parameters<NonNullable<BotsGroundedResearchPorts["ground"]>>[0]) => ({
      brief: "Grounded brief [1]",
      citations: [1],
      limitations: [],
    }),
  );
  const readMemories = vi.fn(async () => "Explicit enabled memory");
  const ports: BotsGroundedResearchPorts = {
    authorize: async () => allowed,
    signal: new AbortController().signal,
    readPage,
    search,
    ground,
    readMemories,
  };
  return {
    ports,
    readPage,
    search,
    ground,
    readMemories,
    revoke: () => {
      allowed = false;
    },
  };
}
const input = { topic: "Documented behavior", queries: ["official documentation"] };
it("authenticates before parsing/search/model and bounds one to three queries", async () => {
  const f = fixture();
  f.revoke();
  await expect(runBotsGroundedResearch(null, f.ports)).rejects.toThrow("SONG_RESEARCH_DENIED");
  expect(f.search).not.toHaveBeenCalled();
  expect(f.ground).not.toHaveBeenCalled();
  const g = fixture();
  await expect(
    runBotsGroundedResearch({ ...input, queries: ["a", "b", "c", "d"] }, g.ports),
  ).rejects.toThrow("SONG_RESEARCH_INVALID");
  expect(g.search).not.toHaveBeenCalled();
});
it("deduplicates to five public sources, grounds only those sources, and keeps memory opt-in", async () => {
  const f = fixture();
  const result = await runBotsGroundedResearch(input, f.ports);
  expect(result.sources).toHaveLength(5);
  expect(f.readPage).toHaveBeenCalledTimes(5);
  expect(f.readMemories).not.toHaveBeenCalled();
  expect(f.ground.mock.calls[0]?.[0]).toMatchObject({ memories: null, sources: result.sources });
  const g = fixture();
  await runBotsGroundedResearch({ ...input, includeMemories: true }, g.ports);
  expect(g.readMemories).toHaveBeenCalledOnce();
});
it("does not invent a configured search/model and still supports explicit source reading", async () => {
  const f = fixture();
  delete f.ports.search;
  await expect(runBotsGroundedResearch(input, f.ports)).rejects.toThrow(
    "SONG_RESEARCH_SEARCH_UNAVAILABLE",
  );
  const result = await runBotsGroundedResearch(
    { ...input, urls: ["https://example.com/docs"] },
    f.ports,
  );
  expect(result.sources).toHaveLength(1);
  expect(result.limitations[0]).toContain("not configured");
  delete f.ports.ground;
  await expect(
    runBotsGroundedResearch({ ...input, urls: ["https://example.com/docs"] }, f.ports),
  ).rejects.toThrow("SONG_RESEARCH_MODEL_UNAVAILABLE");
});
it("current revocation suppresses sources before model execution and suppresses late model output", async () => {
  const f = fixture();
  f.search.mockImplementation(async () => {
    f.revoke();
    return [{ url: "https://example.com" }];
  });
  await expect(runBotsGroundedResearch(input, f.ports)).rejects.toThrow("SONG_RESEARCH_DENIED");
  expect(f.ground).not.toHaveBeenCalled();
  const g = fixture();
  g.ground.mockImplementation(async () => {
    g.revoke();
    return { brief: "must not escape", citations: [1], limitations: [] };
  });
  await expect(runBotsGroundedResearch(input, g.ports)).rejects.toThrow("SONG_RESEARCH_DENIED");
});
it("denies memory before invoking a model, invalid citations and cancellation", async () => {
  const f = fixture();
  delete f.ports.readMemories;
  await expect(
    runBotsGroundedResearch({ ...input, includeMemories: true }, f.ports),
  ).rejects.toThrow("SONG_RESEARCH_MEMORY_DENIED");
  expect(f.ground).not.toHaveBeenCalled();
  const g = fixture();
  g.ground.mockResolvedValue({ brief: "Claim with no source", citations: [5], limitations: [] });
  g.search.mockResolvedValue([{ url: "https://example.com" }]);
  await expect(runBotsGroundedResearch(input, g.ports)).rejects.toThrow(
    "SONG_RESEARCH_GROUNDING_INVALID",
  );
  await expect(
    runBotsGroundedResearch(input, { ...g.ports, signal: AbortSignal.abort() }),
  ).rejects.toThrow("SONG_RESEARCH_CANCELLED");
});
