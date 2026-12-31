import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTempDirSync, removeTempDir } from "../../../test-utils/temp-dir.js";
import { TranscriptIndex } from "./index-store.js";
import {
  searchTranscripts,
  type SearchableChat,
  type TranscriptSearchInput,
  type TranscriptSource,
} from "./search.js";

// Made-up chats only: no test reads saved history.
type Line = [role: "user" | "assistant" | "tool", text: string, day?: number];

function source(chats: Record<string, Line[]>, children: Record<string, string[]> = {}) {
  const history = new Map(Object.entries(chats));
  const versions = new Map<string, number>();
  const key = (scope: { agentId: string; subagentId?: string }) =>
    scope.subagentId ? `${scope.agentId}/${scope.subagentId}` : scope.agentId;
  const port: TranscriptSource = {
    async describe(scope) {
      const lines = history.get(key(scope));
      return lines
        ? { epoch: "e", seq: lines.length, retirementCount: versions.get(key(scope)) ?? 0 }
        : null;
    },
    async listChildren(agentId) {
      return (children[agentId] ?? []).map((subagentId) => ({
        subagentId,
        retired: false,
        descriptor: { title: `Helper ${subagentId}` },
      }));
    },
    async readRows(scope) {
      return (history.get(key(scope)) ?? []).map(([role, text, day], index) => ({
        seq: index + 1,
        timestamp: new Date(Date.UTC(2026, 0, day ?? 1, 0, index)).toISOString(),
        item: { type: role === "tool" ? "tool_call" : `${role}_message`, text },
      }));
    },
  };
  return {
    port,
    rewind(id: string, lines: Line[]) {
      history.set(id, lines);
      versions.set(id, (versions.get(id) ?? 0) + 1);
    },
  };
}

function chat(agentId: string, extra: Partial<SearchableChat> = {}): SearchableChat {
  return {
    agentId,
    title: agentId,
    provider: "claude",
    workspaceId: "w",
    projectId: "p1",
    projectName: "Project one",
    archivedAt: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...extra,
  };
}

describe("transcript search", () => {
  let home: string;
  let index: TranscriptIndex;
  beforeEach(async () => {
    home = createTempDirSync("transcript-search-");
    index = await TranscriptIndex.open(path.join(home, "messages.db"));
  });
  afterEach(async () => {
    index.close();
    await removeTempDir(home);
  });

  function run(
    chats: SearchableChat[],
    history: TranscriptSource,
    request: TranscriptSearchInput["request"],
    extra: Partial<TranscriptSearchInput> = {},
  ) {
    return searchTranscripts({
      request,
      chats,
      existingAgentIds: new Set(chats.map((entry) => entry.agentId)),
      index,
      source: history,
      isActive: () => true,
      ...extra,
    });
  }

  it("finds every word by its beginning, across messages, with highlights and context", async () => {
    const history = source({
      a: [
        ["user", "Please fix the deployment script"],
        ["assistant", "The rollback step was missing"],
      ],
      b: [["user", "deployment only"]],
    });
    const found = await run([chat("a"), chat("b")], history.port, {
      query: "deploy rollb",
      mode: "words",
    });
    expect(found.results.map((result) => result.agentId)).toEqual(["a"]);
    const [first, second] = found.results[0].matches;
    expect(first.snippet.slice(...first.highlights[0])).toBe("deployment");
    expect(first.after).toBe("The rollback step was missing");
    expect(second.role).toBe("assistant");
    expect(found.coverage).toMatchObject({ chats: 2, searched: 2, pending: 0 });
  });

  it("never returns a chat it was not given, even when the index holds it", async () => {
    const history = source({ a: [["user", "secret plan"]], b: [["user", "secret plan"]] });
    const request = { query: "secret", mode: "words" } as const;
    await run([chat("a"), chat("b")], history.port, request);
    for (const mode of ["words", "exact", "regex"] as const) {
      const found = await run(
        [chat("a")],
        history.port,
        { query: "secret", mode },
        { existingAgentIds: new Set(["a", "b"]) },
      );
      expect(found.results.map((result) => result.agentId)).toEqual(["a"]);
    }
  });

  it("searches only user and assistant text", async () => {
    const history = source({ a: [["tool", "token-value"]] });
    const found = await run([chat("a")], history.port, { query: "token", mode: "words" });
    expect(found.results).toEqual([]);
  });

  it("matches exact text with its case, and patterns without it unless asked", async () => {
    const history = source({ a: [["user", "Error: E42 in Loader"]] });
    const count = async (request: TranscriptSearchInput["request"]) =>
      (await run([chat("a")], history.port, request)).results.length;
    expect(await count({ query: "E42 in Loader", mode: "exact" })).toBe(1);
    expect(await count({ query: "e42 in loader", mode: "exact" })).toBe(0);
    expect(await count({ query: "e\\d+ in", mode: "regex" })).toBe(1);
    expect(await count({ query: "e\\d+ in", mode: "regex", matchCase: true })).toBe(0);
  });

  it("reports a bad or runaway pattern instead of stalling", async () => {
    const history = source({ a: [["user", `${"a".repeat(40)}!`]] });
    const bad = await run([chat("a")], history.port, { query: "(", mode: "regex" });
    expect(bad.error).toBe("invalid_pattern");
    const slow = await run(
      [chat("a")],
      history.port,
      { query: "(a+)+$", mode: "regex" },
      { scanBudgetMs: 100 },
    );
    expect(slow.error).toBe("pattern_too_slow");
  });

  it("filters by project, provider, status, date and subagents", async () => {
    const history = source(
      {
        a: [["user", "cache", 1]],
        b: [["user", "cache", 20]],
        "a/s1": [["assistant", "cache in a helper"]],
      },
      { a: ["s1"] },
    );
    const chats = [
      chat("a", { archivedAt: "2026-01-02T00:00:00.000Z" }),
      chat("b", { projectId: "p2", projectName: "Project two", provider: "codex" }),
    ];
    const ids = async (filter: NonNullable<TranscriptSearchInput["request"]["filter"]>) =>
      (await run(chats, history.port, { query: "cache", mode: "words", filter })).results
        .map((result) => [result.agentId, result.subagentId].filter(Boolean).join("/"))
        .sort();
    expect(await ids({})).toEqual(["a", "a/s1", "b"]);
    expect(await ids({ includeSubagents: false })).toEqual(["a", "b"]);
    expect(await ids({ status: "archived" })).toEqual(["a", "a/s1"]);
    expect(await ids({ status: "open" })).toEqual(["b"]);
    expect(await ids({ projectId: "p2" })).toEqual(["b"]);
    expect(await ids({ provider: "codex" })).toEqual(["b"]);
    expect(await ids({ since: "2026-01-10T00:00:00.000Z" })).toEqual(["b"]);
  });

  it("forgets rewound text and deleted chats", async () => {
    const history = source({ a: [["user", "old wording"]] });
    const request = { query: "wording", mode: "words" } as const;
    expect((await run([chat("a")], history.port, request)).results).toHaveLength(1);
    history.rewind("a", [["user", "new text"]]);
    expect((await run([chat("a")], history.port, request)).results).toEqual([]);
    await run([], history.port, request);
    expect(index.signature({ agentId: "a", subagentId: "" })).toBeNull();
  });

  it("says what is still pending or was never saved, and finishes when asked again", async () => {
    const history = source({ a: [["user", "needle"]] });
    const chats = [chat("a"), chat("never-saved")];
    const request = { query: "needle", mode: "words" } as const;
    const first = await run(chats, history.port, request, { indexBudgetMs: 0 });
    expect(first.coverage).toMatchObject({ searched: 0, pending: 1, withoutMessages: 1 });
    const second = await run(chats, history.port, request);
    expect(second.coverage).toMatchObject({ searched: 1, pending: 0, withoutMessages: 1 });
    expect(second.results).toHaveLength(1);
  });

  it("rebuilds an index file that is damaged", async () => {
    const file = path.join(home, "broken", "messages.db");
    mkdirSync(path.dirname(file));
    writeFileSync(file, "not a database".repeat(100));
    const rebuilt = await TranscriptIndex.open(file);
    expect(rebuilt.signature({ agentId: "a", subagentId: "" })).toBeNull();
    rebuilt.close();
  });
});
