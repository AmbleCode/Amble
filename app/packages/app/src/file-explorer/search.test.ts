import { describe, expect, it, vi } from "vitest";
import {
  buildSearchSnippet,
  findSearchHighlight,
  formatSearchResultLabel,
  initialFileSearchSession,
  reduceFileSearch,
  searchWorkspaceNamesAndContents,
  type FileSearchResponse,
  type FileSearchSession,
} from "./search";

const manyMatches = (prefix: string) =>
  Array.from({ length: 180 }, (_, i) => ({ path: `${prefix}-${i}.ts` }));

describe("root-wide name and content search", () => {
  const query = {
    cwd: "/approved",
    query: "needle",
    matchCase: true,
    wholeWord: true,
    regex: false,
  };
  const response = (results: FileSearchResponse["results"]): FileSearchResponse => ({
    results,
    scanned: 8,
    skipped: 1,
    truncated: false,
  });

  it("uses exactly two bounded existing searches and drops any hidden narrower scope", async () => {
    const searchFiles = vi.fn(async () => response([]));
    const legacyScopedQuery = { ...query, scope: "old/folder" };
    await searchWorkspaceNamesAndContents({ searchFiles }, legacyScopedQuery);
    expect(searchFiles.mock.calls).toEqual([
      [{ ...query, mode: "files", limit: 125 }],
      [{ ...query, mode: "text", limit: 125 }],
    ]);
  });

  it("opens content hits at their location without duplicate filename rows", async () => {
    const searchFiles = vi
      .fn()
      .mockResolvedValueOnce(response([{ path: "needle.ts" }, { path: "names-only.ts" }]))
      .mockResolvedValueOnce(
        response([
          { path: "needle.ts", line: 4, column: 7, preview: "needle" },
          { path: "needle.ts", line: 4, column: 7, preview: "needle" },
          { path: "needle.ts", line: 5, column: 1, preview: "needle" },
        ]),
      );
    const result = await searchWorkspaceNamesAndContents({ searchFiles }, query);
    expect(result.results).toEqual([
      { path: "names-only.ts" },
      { path: "needle.ts", line: 4, column: 7, preview: "needle" },
      { path: "needle.ts", line: 5, column: 1, preview: "needle" },
    ]);
    expect(result).toMatchObject({ scanned: 16, skipped: 2, unavailableModes: [] });
  });

  it.each(["files", "text"] as const)(
    "keeps successful matches when %s search fails without disclosing the rejection",
    async (mode) => {
      const searchFiles = vi.fn(async (input: { mode: string }) => {
        if (input.mode === mode) throw new Error("PRIVATE HOST DETAILS");
        return response([{ path: "available.ts" }]);
      });
      const result = await searchWorkspaceNamesAndContents({ searchFiles }, query);
      expect(result.results).toEqual([{ path: "available.ts" }]);
      expect(result.unavailableModes).toEqual([mode]);
      expect(JSON.stringify(result)).not.toContain("PRIVATE");
    },
  );

  it("preserves failure for both searches including synchronous rejection", async () => {
    const result = await searchWorkspaceNamesAndContents(
      {
        searchFiles: () => {
          throw new Error("denied");
        },
      },
      query,
    );
    expect(result.unavailableModes).toEqual(["files", "text"]);
    expect(result.results).toEqual([]);
  });

  it("caps a combined result and retains a host truncation notice", async () => {
    const searchFiles = vi.fn(async (input: { mode: string }) => ({
      ...response(manyMatches(input.mode)),
      truncated: input.mode === "text",
    }));
    const result = await searchWorkspaceNamesAndContents({ searchFiles }, query);
    expect(result.results).toHaveLength(250);
    expect(result.truncated).toBe(true);
  });
});

describe("formatSearchResultLabel", () => {
  it("renders path:line for content matches", () => {
    expect(formatSearchResultLabel({ path: "src/app.ts", line: 12 })).toBe("src/app.ts:12");
  });

  it("renders the bare path for filename matches", () => {
    expect(formatSearchResultLabel({ path: "src/app.ts" })).toBe("src/app.ts");
  });
});

describe("buildSearchSnippet", () => {
  it("splits the preview around the matching text", () => {
    const segments = buildSearchSnippet(
      { path: "a.ts", line: 1, preview: "const needle = 1;" },
      { query: "needle", matchCase: false, wholeWord: false, regex: false },
    );
    expect(segments).toEqual([
      { text: "const ", highlighted: false },
      { text: "needle", highlighted: true },
      { text: " = 1;", highlighted: false },
    ]);
  });

  it("honours whole-word matching when highlighting", () => {
    expect(
      findSearchHighlight("needles and needle", {
        query: "needle",
        matchCase: false,
        wholeWord: true,
        regex: false,
      }),
    ).toEqual({ index: 12, length: 6 });
  });

  it("honours case-sensitive matching when highlighting", () => {
    expect(
      findSearchHighlight("Needle needle", {
        query: "needle",
        matchCase: true,
        wholeWord: false,
        regex: false,
      }),
    ).toEqual({ index: 7, length: 6 });
  });

  it("highlights a regular-expression match", () => {
    expect(
      findSearchHighlight("value = 42;", {
        query: "\\d+",
        matchCase: false,
        wholeWord: false,
        regex: true,
      }),
    ).toEqual({ index: 8, length: 2 });
  });

  it("returns a single unhighlighted segment when the preview does not contain the query", () => {
    expect(
      buildSearchSnippet(
        { path: "a.ts", line: 1, preview: "no match here" },
        { query: "absent", matchCase: false, wholeWord: false, regex: false },
      ),
    ).toEqual([{ text: "no match here", highlighted: false }]);
  });
});

describe("reduceFileSearch", () => {
  it("transitions idle to loading to results", () => {
    const started = reduceFileSearch(initialFileSearchSession(), {
      type: "start",
      token: 1,
      query: "needle",
    });
    expect(started.state.status).toBe("loading");
    expect(started.state.query).toBe("needle");

    const resolved = reduceFileSearch(started, {
      type: "resolve",
      token: 1,
      response: {
        results: [{ path: "a.ts", line: 3 }],
        scanned: 4,
        skipped: 1,
        truncated: false,
      },
    });
    expect(resolved.state).toEqual({
      status: "results",
      query: "needle",
      results: [{ path: "a.ts", line: 3 }],
      truncated: false,
      skipped: 1,
      scanned: 4,
      error: null,
    });
  });

  it("reports the empty state when a search returns no matches", () => {
    const started = reduceFileSearch(initialFileSearchSession(), {
      type: "start",
      token: 1,
      query: "absence",
    });
    const resolved = reduceFileSearch(started, {
      type: "resolve",
      token: 1,
      response: { results: [], scanned: 2, skipped: 0, truncated: false },
    });
    expect(resolved.state.status).toBe("empty");
    expect(resolved.state.results).toEqual([]);
  });

  it("reports an actionable error state", () => {
    const started = reduceFileSearch(initialFileSearchSession(), {
      type: "start",
      token: 1,
      query: "needle",
    });
    const failed = reduceFileSearch(started, {
      type: "fail",
      token: 1,
      message: "Search unavailable. Refresh and try again.",
    });
    expect(failed.state.status).toBe("error");
    expect(failed.state.error).toBe("Search unavailable. Refresh and try again.");
    expect(failed.state.results).toEqual([]);
  });

  it("does not clobber a newer query with a superseded response", () => {
    let session: FileSearchSession = initialFileSearchSession();
    session = reduceFileSearch(session, { type: "start", token: 1, query: "first" });
    session = reduceFileSearch(session, { type: "start", token: 2, query: "second" });

    const superseded = reduceFileSearch(session, {
      type: "resolve",
      token: 1,
      response: {
        results: [{ path: "old.ts", line: 1 }],
        scanned: 1,
        skipped: 0,
        truncated: false,
      },
    });
    expect(superseded).toBe(session);
    expect(superseded.state.query).toBe("second");
    expect(superseded.state.status).toBe("loading");

    const current = reduceFileSearch(superseded, {
      type: "resolve",
      token: 2,
      response: {
        results: [{ path: "new.ts", line: 9 }],
        scanned: 1,
        skipped: 0,
        truncated: false,
      },
    });
    expect(current.state.status).toBe("results");
    expect(current.state.results).toEqual([{ path: "new.ts", line: 9 }]);
  });

  it("ignores a superseded failure", () => {
    let session: FileSearchSession = initialFileSearchSession();
    session = reduceFileSearch(session, { type: "start", token: 1, query: "first" });
    session = reduceFileSearch(session, { type: "start", token: 2, query: "second" });
    const staleFailure = reduceFileSearch(session, {
      type: "fail",
      token: 1,
      message: "old failure",
    });
    expect(staleFailure).toBe(session);
    expect(staleFailure.state.status).toBe("loading");
  });
});
