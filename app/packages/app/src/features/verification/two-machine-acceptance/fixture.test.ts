import { describe, expect, it } from "vitest";
import { buildHostFixture, listFixtureWorkspaces, sourceModelReady } from "./fixture";

describe("two-machine fixture selection", () => {
  it("lists only host workspaces and ready selectable models with a mapped remote source", () => {
    const fixture = buildHostFixture({
      client: {} as never,
      generation: 7,
      workspaces: {
        entries: [
          {
            id: "workspace-b",
            projectDisplayName: "Disposable",
            name: "test",
            projectRootPath: "/approved",
          },
        ],
      } as never,
      providers: {
        entries: [
          {
            provider: "codex",
            enabled: true,
            status: "ready",
            models: [{ id: "local" }, { id: "hidden", isSelectable: false }],
          },
          {
            provider: "remote-a",
            enabled: true,
            status: "ready",
            models: [{ id: "remote-model" }],
          },
          { provider: "offline", enabled: true, status: "unavailable", models: [{ id: "bad" }] },
        ],
      } as never,
      config: {
        config: {
          providers: {
            "remote-a": {
              extends: "remote",
              remoteModels: [
                { sourceServerId: "host-a", provider: "codex", model: "remote-model" },
              ],
            },
          },
        },
      } as never,
    });
    expect(fixture.workspaces).toMatchObject([{ id: "workspace-b", cwd: "/approved" }]);
    expect(fixture.models).toMatchObject([
      { provider: "codex", model: "local" },
      {
        provider: "remote-a",
        model: "remote-model",
        sourceServerId: "host-a",
        sourceProvider: "codex",
      },
    ]);
  });

  it("does not offer an unmapped remote provider as a local model", () => {
    const fixture = buildHostFixture({
      client: {} as never,
      generation: 1,
      workspaces: { entries: [] } as never,
      providers: {
        entries: [
          {
            provider: "remote-unmapped",
            enabled: true,
            status: "ready",
            models: [{ id: "model" }],
          },
        ],
      } as never,
      config: null,
    });
    expect(fixture.models).toEqual([]);
  });

  it("does not claim a source provider when duplicate model ids bind different providers", () => {
    const fixture = buildHostFixture({
      client: {} as never,
      generation: 1,
      workspaces: { entries: [] } as never,
      providers: {
        entries: [
          { provider: "remote-a", enabled: true, status: "ready", models: [{ id: "same" }] },
        ],
      } as never,
      config: {
        config: {
          providers: {
            "remote-a": {
              extends: "remote",
              remoteModels: [
                { sourceServerId: "host-a", provider: "codex", model: "same" },
                { sourceServerId: "host-a", provider: "opencode", model: "same" },
              ],
            },
          },
        },
      } as never,
    });
    expect(fixture.models).toEqual([]);
  });

  it("requires the configured provider and model to be ready on the source computer", () => {
    const selected = {
      provider: "remote-a",
      model: "source-model",
      label: "remote",
      sourceServerId: "host-a",
      sourceProvider: "codex",
    };
    const source = {
      client: {} as never,
      generation: 1,
      workspaces: [],
      models: [{ provider: "codex", model: "source-model", label: "ready" }],
    };
    expect(sourceModelReady(selected, source)).toBe(true);
    expect(sourceModelReady(selected, { ...source, models: [] })).toBe(false);
    expect(sourceModelReady({ ...selected, sourceProvider: "opencode" }, source)).toBe(false);
  });

  it("reads all authorized workspace pages and rejects an incomplete list", async () => {
    const fetchWorkspaces = async (options?: { page?: { cursor?: string } }) =>
      options?.page?.cursor
        ? { entries: [{ id: "second" }], pageInfo: { hasMore: false, nextCursor: null } }
        : { entries: [{ id: "first" }], pageInfo: { hasMore: true, nextCursor: "next" } };
    const result = await listFixtureWorkspaces({ fetchWorkspaces } as never);
    expect(result.entries.map((entry) => entry.id)).toEqual(["first", "second"]);
    await expect(
      listFixtureWorkspaces({
        fetchWorkspaces: async () => ({
          entries: [],
          pageInfo: { hasMore: true, nextCursor: null },
        }),
      } as never),
    ).rejects.toThrow("WORKSPACE_LIST_INCOMPLETE");
  });
});
