import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client";

const input = {
  cwd: "C:/approved",
  workspaceId: "workspace",
  agentId: "agent",
  selection: { provider: "codex", model: "chosen-model", thinkingOptionId: "xhigh" },
  text: "Improve search",
};
function fixture(supported = true) {
  const send = vi.fn();
  const cancel = vi.fn();
  const client = Object.assign(Object.create(DaemonClient.prototype), {
    lastServerInfoMessage: { features: { semanticSearch: supported, promptRefinement: supported } },
    connectionState: { status: "connected" },
    createRequestId: () => "exact-request",
    sendNamespacedCorrelatedSessionRequest: send,
    sendSessionMessageStrict: cancel,
  }) as DaemonClient;
  return { client, send, cancel };
}
test("older hosts receive no unknown assistance operation", async () => {
  const f = fixture(false);
  await expect(f.client.refinePrompt(input)).rejects.toThrow("UNAVAILABLE");
  await expect(
    f.client.executeSemanticSearch({ ...input, input: { action: "status" } }),
  ).rejects.toThrow("UNAVAILABLE");
  expect(f.send).not.toHaveBeenCalled();
});
test("refinement forwards exact selected model, rejects foreign scope and never submits a chat turn", async () => {
  const f = fixture();
  f.send.mockResolvedValueOnce({ workspaceId: "workspace", text: "Proposed request", error: null });
  expect(await f.client.refinePrompt(input)).toBe("Proposed request");
  expect(f.send).toHaveBeenCalledExactlyOnceWith({
    requestId: "exact-request",
    message: { type: "composer.refine.request", input },
    timeout: 120000,
  });
  f.send.mockResolvedValueOnce({ workspaceId: "foreign", text: "Foreign result", error: null });
  await expect(f.client.refinePrompt(input)).rejects.toThrow("SCOPE_CHANGED");
});
test("closing refinement sends only the correlated cancellation and removes its listener", async () => {
  const f = fixture();
  let finish!: (value: unknown) => void;
  f.send.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const controller = new AbortController();
  const pending = f.client.refinePrompt(input, { signal: controller.signal });
  controller.abort();
  expect(f.cancel).toHaveBeenCalledExactlyOnceWith({
    type: "composer.refine.cancel",
    requestId: "exact-request",
    workspaceId: "workspace",
  });
  finish({ workspaceId: "workspace", text: null, error: "PROMPT_REFINEMENT_CANCELLED" });
  await expect(pending).rejects.toThrow("CANCELLED");
  const g = fixture();
  const already = new AbortController();
  already.abort();
  await expect(g.client.refinePrompt(input, { signal: already.signal })).rejects.toThrow(
    "CANCELLED",
  );
  expect(g.send).not.toHaveBeenCalled();
});
test("semantic citations retain exact agent, workspace and checkout scope", async () => {
  const f = fixture();
  const query = {
    agentId: "agent",
    workspaceId: "workspace",
    cwd: "C:/approved",
    input: { action: "search", query: "revocation" },
  } as const;
  const result = {
    status: "ready",
    enabled: true,
    indexedFiles: 0,
    chunks: 0,
    skipped: 0,
    limited: false,
  };
  f.send.mockResolvedValueOnce({ ...query, result });
  expect(await f.client.executeSemanticSearch(query)).toEqual(result);
  f.send.mockResolvedValueOnce({ ...query, agentId: "foreign", result });
  await expect(f.client.executeSemanticSearch(query)).rejects.toThrow("SCOPE_CHANGED");
});
