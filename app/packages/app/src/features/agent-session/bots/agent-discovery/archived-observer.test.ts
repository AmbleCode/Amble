import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import { emptyDotsData } from "../model";
import { createDotsRepository } from "../repository";
import { observeArchivedBots } from "./archived-observer";

const state = vi.hoisted(() => ({
  client: null as unknown,
  links: {} as Record<string, unknown>,
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getSnapshot: () => ({ client: state.client }) }),
  isHostRuntimeConnected: () => true,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: { getState: () => ({ sessions: {} }) },
}));
vi.mock("../host-sync/links", () => ({
  useHostLinks: { getState: () => ({ links: state.links }) },
}));
vi.mock("../host-sync/ownership-storage", () => ({ claimedBotComputer: () => null }));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const linked = (botIds: string[]) => ({
  kind: "linked",
  controller: {
    getSnapshot: () => ({ phase: "ready", remote: { bots: botIds.map((id) => ({ id })) } }),
  },
});
const entry = (dotId: string, archivedAt: string | null, id = `${dotId}-${archivedAt}`) => ({
  agent: {
    id,
    archivedAt,
    labels: {
      [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
        version: 1,
        dotId,
        name: dotId,
        instructions: "x",
        createdAt: 1,
      }),
    },
  },
});
const page = (entries: unknown[], nextCursor: string | null = null) => ({
  entries,
  pageInfo: { hasMore: nextCursor !== null, nextCursor, prevCursor: null },
});

async function run(
  pages: Array<ReturnType<typeof page> | Error>,
  imported: Record<string, ReturnType<typeof entry>> = {},
) {
  const fetchAgentHistory = vi.fn(async () => {
    const next = pages.shift() ?? new Error("unexpected read");
    if (next instanceof Error) throw next;
    return next;
  });
  const fetchAgent = vi.fn(async ({ agentId }: { agentId: string }) => imported[agentId] ?? null);
  state.client = { fetchAgent, fetchAgentHistory, supportsBackgroundWorkspaces: () => true };
  state.links = { computer: linked(["current"]) };
  let stored: string | null = JSON.stringify({
    ...emptyDotsData(),
    hostSongImports: Object.keys(imported).map((id) => JSON.stringify(["computer", id])),
    dots: ["current", "archived", "used", "new"].map((id) => ({
      id,
      name: id,
      instructions: "",
      spaceId: null,
    })),
  });
  const repository = createDotsRepository({
    getItem: async () => stored,
    setItem: async (_key, value) => {
      stored = value;
    },
    removeItem: async () => {
      stored = null;
    },
  });
  await repository.load();
  const stop = observeArchivedBots(repository);
  await vi.advanceTimersByTimeAsync(1_000);
  stop();
  return {
    kept: repository.getSnapshot().data.dots.map((dot) => dot.id),
    fetchAgent,
    fetchAgentHistory,
  };
}

test("a chatless bot goes only when every conversation in the whole history is archived", async () => {
  const { kept, fetchAgentHistory } = await run([
    page([entry("archived", "2026-01-01"), entry("used", "2026-01-01")], "second"),
    page([entry("used", null)]),
  ]);
  expect(kept).toEqual(["current", "used", "new"]);
  expect(fetchAgentHistory).toHaveBeenCalledTimes(2);
  expect(fetchAgentHistory).toHaveBeenLastCalledWith({
    filter: { includeArchived: true, includeBackground: true },
    sort: [{ key: "created_at", direction: "asc" }],
    page: { limit: 200, cursor: "second" },
  });
});

test("a history that cannot be read to the end removes nothing", async () => {
  const { kept } = await run([
    page([entry("archived", "2026-01-01")], "second"),
    new Error("offline"),
  ]);
  expect(kept).toEqual(["current", "archived", "used", "new"]);
});

test("an imported conversation that history leaves out still speaks for its bot", async () => {
  const { kept, fetchAgent } = await run([page([entry("used", "2026-01-01", "listed")])], {
    listed: entry("used", "2026-01-01", "listed"),
    "unlisted-old": entry("archived", "2026-01-01", "unlisted-old"),
    "unlisted-live": entry("used", null, "unlisted-live"),
  });
  expect(kept).toEqual(["current", "used", "new"]);
  expect(fetchAgent.mock.calls.map(([options]) => options.agentId)).toEqual([
    "unlisted-old",
    "unlisted-live",
  ]);
});
