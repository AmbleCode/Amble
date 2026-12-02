import { expect, test, vi } from "vitest";
import type { AgentSnapshotPayload } from "@getpaseo/protocol/messages";
import { fetchAllAgents } from "./agent-directory.js";

const agent = (id: string) => ({ id }) as AgentSnapshotPayload;

test("directory traversal retains every page and the caller's visibility filter", async () => {
  const fetchAgents = vi
    .fn()
    .mockResolvedValueOnce({
      entries: Array.from({ length: 200 }, (_, index) => ({ agent: agent(String(index)) })),
      pageInfo: { nextCursor: "older-agents" },
    })
    .mockResolvedValueOnce({
      entries: [{ agent: agent("oldest") }],
      pageInfo: { nextCursor: null },
    });
  const result = await fetchAllAgents(
    { fetchAgents },
    { filter: { includeArchived: true, labels: { task: "selected" } } },
  );
  expect(result).toHaveLength(201);
  expect(result.at(-1)?.id).toBe("oldest");
  expect(fetchAgents.mock.calls.map(([options]) => options.filter)).toEqual([
    { includeArchived: true, labels: { task: "selected" } },
    { includeArchived: true, labels: { task: "selected" } },
  ]);
  expect(fetchAgents.mock.calls.map(([options]) => options.sort)).toEqual([
    [{ key: "created_at", direction: "desc" }],
    [{ key: "created_at", direction: "desc" }],
  ]);
  expect(fetchAgents.mock.calls[1]?.[0].page.cursor).toBe("older-agents");
});

test("older peers without pageInfo retain their existing one-response behavior", async () => {
  const fetchAgents = vi.fn(async () => ({ entries: [{ agent: agent("legacy") }] }));
  expect(await fetchAllAgents({ fetchAgents })).toEqual([agent("legacy")]);
  expect(fetchAgents).toHaveBeenCalledTimes(1);
});

test("a failed later page rejects instead of returning an incomplete directory", async () => {
  const fetchAgents = vi
    .fn()
    .mockResolvedValueOnce({
      entries: [{ agent: agent("first") }],
      pageInfo: { nextCursor: "next" },
    })
    .mockRejectedValueOnce(new Error("directory unavailable"));
  await expect(fetchAllAgents({ fetchAgents })).rejects.toThrow("directory unavailable");
});
