import { expect, test, vi } from "vitest";
import { openSemanticSearch, type SemanticSearchClient } from "./model";
import type { SemanticSearchResult } from "@getpaseo/protocol/semantic-search";

const passage = {
  path: "src/session.ts",
  line: 1,
  endLine: 2,
  revision: "version-1",
  text: "revokeAccess();",
  score: 0.99,
};
const ready: SemanticSearchResult = {
  status: "ready",
  enabled: true,
  indexedFiles: 1,
  chunks: 1,
  skipped: 0,
  limited: false,
  model: "local-test",
  endpoint: "http://127.0.0.1:11434/v1/embeddings",
  results: [passage],
};
function setup(execute = vi.fn<SemanticSearchClient["executeSemanticSearch"]>(async () => ready)) {
  const model = openSemanticSearch("checkout");
  const client: SemanticSearchClient = { executeSemanticSearch: execute };
  const scope = { client, agentId: "agent", workspaceId: "workspace", active: true, visible: true };
  model.configure(scope);
  return { model, client, scope, execute };
}
test("retrieval does not index and selected results are explicitly revalidated before draft insertion", async () => {
  const { model, execute } = setup();
  await model.refresh();
  model.setQuery("How does access end?");
  await model.search();
  expect(execute.mock.calls.map((call) => call[0].input.action)).toEqual(["status", "search"]);
  const use = vi.fn(async () => undefined);
  expect(use).not.toHaveBeenCalled();
  model.select(0);
  await model.useSelected(use);
  expect(execute).toHaveBeenLastCalledWith({
    agentId: "agent",
    workspaceId: "workspace",
    cwd: "checkout",
    input: {
      action: "resolve",
      results: [{ path: passage.path, revision: passage.revision, line: 1, endLine: 2 }],
    },
  });
  expect(use).toHaveBeenCalledWith({
    files: [],
    text: expect.stringContaining("src/session.ts:1-2; read revision version-1"),
  });
});
test("source failure refuses insertion and clears retained selection", async () => {
  const execute = vi.fn<SemanticSearchClient["executeSemanticSearch"]>(async () => ready);
  const { model } = setup(execute);
  await model.refresh();
  model.setQuery("end access");
  await model.search();
  model.select(0);
  execute.mockResolvedValueOnce({
    ...ready,
    status: "error",
    code: "SEMANTIC_SEARCH_SOURCE_CHANGED",
    results: undefined,
  });
  const use = vi.fn(async () => undefined);
  await model.useSelected(use);
  expect(use).not.toHaveBeenCalled();
  expect(model.getState().selected).toEqual([]);
  expect(model.getState().error).toBe("SEMANTIC_SEARCH_SOURCE_CHANGED");
});
test("hidden and changed identity replies cannot update the next view or insert a draft", async () => {
  let resolve!: (result: SemanticSearchResult) => void;
  const execute = vi.fn<SemanticSearchClient["executeSemanticSearch"]>(
    () =>
      new Promise<SemanticSearchResult>((done) => {
        resolve = done;
      }),
  );
  const { model, scope } = setup(execute);
  const pending = model.refresh();
  model.configure({ ...scope, agentId: "new-agent", visible: false });
  resolve(ready);
  await pending;
  expect(model.getState().result).toBeNull();
  expect(model.getState().busy).toBe(false);
  expect(model.getState().loaded).toBe(false);
});
test("setup edits survive hides, never enable an index and cannot use an old saved value", async () => {
  const { model, scope, execute } = setup(
    vi.fn<SemanticSearchClient["executeSemanticSearch"]>(async () => ({
      ...ready,
      status: "disabled",
      enabled: false,
      results: undefined,
    })),
  );
  model.setModel("installed-model");
  model.setEndpoint("http://127.0.0.1:8080/v1/embeddings");
  await model.index();
  expect(execute).not.toHaveBeenCalled();
  model.configure({ ...scope, visible: false });
  model.configure(scope);
  expect(model.getState().model).toBe("installed-model");
  await model.saveSetup();
  expect(execute).toHaveBeenCalledExactlyOnceWith({
    agentId: "agent",
    workspaceId: "workspace",
    cwd: "checkout",
    input: {
      action: "configure",
      model: "installed-model",
      endpoint: "http://127.0.0.1:8080/v1/embeddings",
    },
  });
  expect(model.getState().dirty).toBe(false);
});

test("new hosts expose explicit modes while old peers keep the legacy request and all query drafts", async () => {
  const { model, client, scope, execute } = setup();
  model.setQuery("revokeAccess");
  await model.search();
  expect(execute.mock.lastCall?.[0].input).toEqual({
    action: "search",
    query: "revokeAccess",
    limit: 12,
  });
  const capable = { ...client, supportsSemanticSearchHybrid: () => true };
  model.configure({ ...scope, client: capable });
  expect(model.getState().searchMode).toBe("hybrid");
  model.setSearchMode("exact");
  model.configure({ ...scope, client: capable, visible: false });
  model.configure({ ...scope, client: capable });
  expect(model.getState().query).toBe("revokeAccess");
  expect(model.getState().searchMode).toBe("exact");
  await model.search();
  expect(execute.mock.lastCall?.[0].input).toEqual({
    action: "search",
    query: "revokeAccess",
    limit: 12,
    mode: "exact",
  });
  model.configure({ ...scope, client: { ...client, supportsSemanticSearchHybrid: () => false } });
  model.setSearchMode("hybrid");
  await model.search();
  expect(execute.mock.lastCall?.[0].input).not.toHaveProperty("mode");
  expect(model.getState().hybridAvailable).toBe(false);
});

test("a hybrid error never causes another mode request or implicit indexing", async () => {
  const { model, client, scope, execute } = setup();
  model.configure({ ...scope, client: { ...client, supportsSemanticSearchHybrid: () => true } });
  execute.mockResolvedValueOnce({
    ...ready,
    status: "error",
    results: undefined,
    code: "SEMANTIC_SEARCH_PROVIDER_UNAVAILABLE",
  });
  model.setQuery("revokeAccess");
  await model.search();
  expect(execute).toHaveBeenCalledTimes(1);
  expect(execute.mock.lastCall?.[0].input).toMatchObject({ action: "search", mode: "hybrid" });
  expect(model.getState().error).toBe("SEMANTIC_SEARCH_PROVIDER_UNAVAILABLE");
  expect(model.getState().result?.results).toBeUndefined();
});
