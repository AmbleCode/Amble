import { describe, expect, it, vi } from "vitest";
import type { DotChat } from "../model";
import {
  currentBotsChatMetadata,
  refreshBotsChatMetadata,
  botsChatTargetKey,
  type BotsChatMetadataClient,
} from "./controller";

const chat = (id: string, dotId = "dot"): DotChat => ({
  draftId: id,
  dotId,
  pageId: null,
  title: "Saved title",
  createdAt: 0,
  serverId: "host",
  workspaceId: "workspace",
  agentId: id,
});
function fixture() {
  let selected = "dot";
  let online = true;
  let rows = [chat("a"), chat("b"), chat("unrelated", "other")];
  let client: BotsChatMetadataClient = {
    fetchAgent: vi.fn(async ({ agentId }) => ({
      agent: {
        id: agentId,
        workspaceId: "workspace",
        title: `Remote ${agentId}`,
        updatedAt: "2026-10-19T12:00:00Z",
      },
    })),
  };
  const ports = {
    current: (dotId: string, row: DotChat) =>
      selected === dotId && rows.some((item) => botsChatTargetKey(item) === botsChatTargetKey(row)),
    client: () => client,
    online: () => online,
  };
  return {
    ports,
    rows: () => rows,
    client: () => client,
    select: (id: string) => {
      selected = id;
    },
    connect: (value: boolean) => {
      online = value;
    },
    replaceClient: (value: BotsChatMetadataClient) => {
      client = value;
    },
    replaceRows: (value: DotChat[]) => {
      rows = value;
    },
    refresh: (limit = 12) => refreshBotsChatMetadata({ dotId: "dot", chats: rows, limit }, ports),
  };
}
describe("Bots exact saved conversation metadata", () => {
  it("reads only visible exact bound links for the selected specialist and preserves local data", async () => {
    const f = fixture();
    const before = structuredClone(f.rows());
    const result = await f.refresh(1);
    expect(f.client().fetchAgent).toHaveBeenCalledExactlyOnceWith({ agentId: "b", timeout: 10000 });
    expect(result).toMatchObject({
      dotId: "dot",
      checked: 1,
      totalBound: 2,
      metadata: {
        b: { title: "Remote b", state: "ready", updatedAt: Date.parse("2026-10-19T12:00:00Z") },
      },
    });
    expect(f.rows()).toEqual(before);
  });
  it("Load more expands known metadata without discovering another host's agent directory", async () => {
    const f = fixture();
    await f.refresh(1);
    const result = await f.refresh(2);
    expect(Object.keys(result.metadata)).toEqual(["b", "a"]);
    expect(
      vi.mocked(f.client().fetchAgent).mock.calls.map(([input]) => input.agentId),
    ).not.toContain("unrelated");
  });
  it("unbound drafts need no host query and remain intact", async () => {
    const f = fixture();
    f.replaceRows([{ ...chat("draft"), serverId: null, workspaceId: null, agentId: null }]);
    expect((await f.refresh()).metadata).toEqual({});
    expect(f.client().fetchAgent).not.toHaveBeenCalled();
  });
  it("offline saved links are retained with truthful metadata state", async () => {
    const f = fixture();
    f.connect(false);
    expect((await f.refresh()).metadata.a).toMatchObject({ state: "offline", title: null });
    expect(f.client().fetchAgent).not.toHaveBeenCalled();
  });
  it("archived and missing agents do not delete saved links", async () => {
    const f = fixture();
    f.replaceClient({
      fetchAgent: async ({ agentId }) =>
        agentId === "a"
          ? {
              agent: {
                id: "a",
                workspaceId: "workspace",
                title: "Archived",
                archivedAt: "2026-10-19",
              },
            }
          : null,
    });
    const result = await f.refresh();
    expect(result.metadata.a?.state).toBe("archived");
    expect(result.metadata.b?.state).toBe("missing");
    expect(f.rows()).toHaveLength(3);
  });
  it("rejects mismatched agent/workspace and internal directory entries", async () => {
    const f = fixture();
    f.replaceClient({
      fetchAgent: async ({ agentId }) => ({
        agent: { id: agentId, workspaceId: "other", title: "SECRET_OTHER_SCOPE", internal: true },
      }),
    });
    const result = await f.refresh();
    expect(result.metadata.a).toMatchObject({ state: "missing", title: null });
    expect(JSON.stringify(result)).not.toContain("SECRET");
  });
  it("provider errors become redacted retry state", async () => {
    const f = fixture();
    f.replaceClient({
      fetchAgent: async () => {
        throw Error("SECRET /private/provider/error");
      },
    });
    const result = await f.refresh();
    expect(result.metadata.a?.state).toBe("failed");
    expect(JSON.stringify(result)).not.toContain("SECRET");
  });
  it("old specialist responses cannot refresh a newly selected specialist", async () => {
    const f = fixture();
    f.replaceClient({
      fetchAgent: async ({ agentId }) => {
        f.select("other");
        return { agent: { id: agentId, workspaceId: "workspace", title: "OLD" } };
      },
    });
    await expect(f.refresh()).rejects.toThrow("SONG_CHAT_SYNC_TARGET_CHANGED");
  });
  it("rebound targets and replaced host clients cannot apply old names", async () => {
    const f = fixture();
    f.replaceClient({
      fetchAgent: async ({ agentId }) => {
        f.replaceClient({ fetchAgent: async () => null });
        return { agent: { id: agentId, workspaceId: "workspace", title: "OLD" } };
      },
    });
    const result = await f.refresh();
    expect(result.metadata.b).toMatchObject({ state: "offline", title: null });
    expect(
      currentBotsChatMetadata({ ...chat("a"), serverId: "elsewhere" }, result.metadata),
    ).toBeNull();
  });
  it("aborted requests and note capacity overflow fail without another RPC", async () => {
    const f = fixture();
    const abort = new AbortController();
    abort.abort();
    await expect(
      refreshBotsChatMetadata({ dotId: "dot", chats: f.rows(), limit: 12 }, f.ports, abort.signal),
    ).rejects.toThrow("SONG_CHAT_SYNC_TARGET_CHANGED");
    await expect(
      refreshBotsChatMetadata(
        { dotId: "dot", chats: Array.from({ length: 513 }, (_, i) => chat(String(i))), limit: 12 },
        f.ports,
      ),
    ).rejects.toThrow("SONG_CHAT_SYNC_INVALID");
    expect(f.client().fetchAgent).not.toHaveBeenCalled();
  });
});
