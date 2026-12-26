import { describe, expect, it, vi } from "vitest";
import { collectLibraryArtifacts, type LibraryArtifact, type ArtifactContext } from "./model";
import { createArtifactCatalog } from "./catalog";
import { createArtifactCatalogPersistence, ARTIFACT_CACHE_STORAGE_KEY } from "./persistent-cache";
import { historyPage, timelinePage } from "./fixtures";

const context: ArtifactContext = {
  serverId: "mac",
  serverName: "Mac",
  agentId: "agent",
  agentTitle: "Report",
  projectId: "harbor",
  projectName: "Harbor",
  workspaceId: "workspace",
  workspaceName: "Review",
  cwd: "/repo",
  archived: true,
};
const references = () =>
  collectLibraryArtifacts(context, [
    {
      kind: "assistant_message",
      id: "reply",
      text: "[Report](report.pdf)",
      timestamp: new Date(1000),
      timelineCursor: { epoch: "epoch", seq: 1, anchorSeq: 1 },
    },
  ]);
function memoryStorage() {
  let raw: string | null = null;
  return {
    getItem: vi.fn(() => raw),
    setItem: vi.fn((_key: string, value: string) => {
      raw = value;
    }),
    removeItem: vi.fn(() => {
      raw = null;
    }),
    raw: () => raw,
  };
}
async function seeded() {
  const storage = memoryStorage();
  const persistence = createArtifactCatalogPersistence(storage);
  persistence.writeHost("mac", references());
  await persistence.flush();
  return storage;
}
const clientFor = () => ({
  fetchAgentHistory: vi.fn().mockResolvedValue(historyPage()),
  fetchAgentTimeline: vi.fn().mockResolvedValue(timelinePage()),
});

describe("persistent artifact catalog", () => {
  it("survives a new app session, deduplicates metadata and excludes bytes, credentials and transcript content", async () => {
    const storage = memoryStorage();
    const first = createArtifactCatalogPersistence(storage);
    const screenshot: LibraryArtifact = {
      ...references()[0],
      artifact: {
        kind: "screenshot",
        id: "image",
        label: "Screenshot",
        dataUri: "private-inline-bytes",
      },
    };
    first.writeHost("mac", [...references(), ...references(), screenshot]);
    await first.flush();
    expect(storage.raw()).not.toContain("private-inline-bytes");
    expect(JSON.parse(storage.raw()!).entries).toHaveLength(2);
    const reopened = createArtifactCatalogPersistence(storage);
    expect(await reopened.readHost("mac")).toHaveLength(2);
    expect(await reopened.readHost("pc")).toEqual([]);
    expect(storage.getItem).toHaveBeenCalledWith(ARTIFACT_CACHE_STORAGE_KEY);
  });

  it("shows saved cards after current directory authorization while timelines are pending, then reconciles deletions", async () => {
    const storage = await seeded();
    const client = clientFor();
    let finish: (page: ReturnType<typeof timelinePage>) => void = () => {};
    client.fetchAgentTimeline.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const persistence = createArtifactCatalogPersistence(storage);
    const catalog = createArtifactCatalog([{ ...context, client }], undefined, { persistence });
    expect(catalog.getSnapshot().entries).toEqual([]);
    const scan = catalog.load();
    await vi.waitFor(() => expect(client.fetchAgentTimeline).toHaveBeenCalledOnce());
    expect(catalog.getSnapshot().entries.map((entry) => entry.artifact.label)).toEqual([
      "report.pdf",
    ]);
    expect(catalog.getSnapshot().hosts[0].status).toBe("loading");
    finish(timelinePage(2, { type: "assistant_message", text: "[Updated](updated.pdf)" }));
    await scan;
    await persistence.flush();
    expect(catalog.getSnapshot().entries.map((entry) => entry.artifact.label)).toEqual([
      "updated.pdf",
    ]);
    expect(
      (await createArtifactCatalogPersistence(storage).readHost("mac")).map(
        (entry) => entry.artifact.label,
      ),
    ).toEqual(["updated.pdf"]);
    catalog.dispose();
  });

  it.each(["missing", "workspace", "project", "denied"])(
    "does not expose stale references when authorization is %s",
    async (reason) => {
      const storage = await seeded();
      const persistence = createArtifactCatalogPersistence(storage);
      const client = clientFor();
      const history = historyPage();
      if (reason === "missing") history.entries = [];
      if (reason === "workspace") history.entries[0].agent.cwd = "/another-worktree";
      if (reason === "project") {
        const { project } = history.entries[0];
        if (!project) throw new Error("Expected a project placement");
        project.projectKey = "another-project";
      }
      client.fetchAgentHistory.mockResolvedValue(history);
      if (reason === "denied") client.fetchAgentHistory.mockRejectedValue(new Error("Denied"));
      client.fetchAgentTimeline.mockResolvedValue({ ...timelinePage(), entries: [] });
      const catalog = createArtifactCatalog([{ ...context, client }], undefined, { persistence });
      const observed: number[] = [];
      catalog.subscribe(() => observed.push(catalog.getSnapshot().entries.length));
      await catalog.load();
      await persistence.flush();
      expect(observed.every((count) => count === 0)).toBe(true);
      expect(await createArtifactCatalogPersistence(storage).readHost("mac")).toEqual([]);
      catalog.dispose();
    },
  );

  it.each(["replacement", "denied", "removed", "disposed"])(
    "retires a pending durable read when %s and prevents late restoration",
    async (reason) => {
      const storage = await seeded();
      let finish: ((raw: string | null) => void) | undefined;
      const raw = storage.raw();
      const backing = {
        ...storage,
        getItem: () =>
          new Promise<string | null>((resolve) => {
            finish = resolve;
          }),
      };
      const persistence = createArtifactCatalogPersistence(backing);
      const client = clientFor();
      const catalog = createArtifactCatalog([{ ...context, client }], undefined, { persistence });
      const scan = catalog.load();
      await vi.waitFor(() => expect(finish).not.toBeUndefined());
      if (reason === "replacement") catalog.updateHosts([{ ...context, client: clientFor() }]);
      if (reason === "denied") catalog.updateHosts([{ ...context, client, denied: true }]);
      if (reason === "removed") catalog.updateHosts([]);
      if (reason === "disposed") catalog.dispose();
      finish!(raw);
      await scan;
      await persistence.flush();
      expect(catalog.getSnapshot().entries).toEqual([]);
      expect(client.fetchAgentHistory).toHaveBeenCalledOnce();
      expect(client.fetchAgentTimeline).not.toHaveBeenCalled();
      if (reason !== "disposed") expect(storage.raw()).toBeNull();
      catalog.dispose();
    },
  );

  it("bounds durable entries, strips unexpected fields and does not rewrite unchanged snapshots", async () => {
    const storage = memoryStorage();
    const cache = createArtifactCatalogPersistence(storage);
    const base = references()[0];
    const entries = Array.from({ length: 5001 }, (_, index) => ({
      ...base,
      mentionedAt: index,
      artifact: { ...base.artifact, id: `report-${index}`, path: `report-${index}.pdf` },
      password: "private-credential",
      transcript: "private-transcript",
    }));
    cache.writeHost("mac", entries);
    await cache.flush();
    expect(JSON.parse(storage.raw()!).entries).toHaveLength(5000);
    expect(storage.raw()).not.toContain("private-credential");
    expect(storage.raw()).not.toContain("private-transcript");
    cache.writeHost("mac", entries);
    await cache.flush();
    expect(storage.setItem).toHaveBeenCalledOnce();
  });

  it("purges removed computers, tolerates corrupt storage and falls back when storage fails", async () => {
    const storage = await seeded();
    const cache = createArtifactCatalogPersistence(storage);
    cache.retainHosts([]);
    await cache.flush();
    expect(storage.raw()).toBeNull();
    storage.setItem("cache", "broken-json");
    expect(await createArtifactCatalogPersistence(storage).readHost("mac")).toEqual([]);
    expect(storage.raw()).toBeNull();
    const broken = createArtifactCatalogPersistence({
      getItem: () => {
        throw new Error("unavailable");
      },
      setItem: () => {
        throw new Error("unavailable");
      },
      removeItem: () => {},
    });
    const catalog = createArtifactCatalog([{ ...context, client: clientFor() }], undefined, {
      persistence: broken,
    });
    await catalog.load();
    await broken.flush();
    expect(catalog.getSnapshot().entries).toHaveLength(1);
    catalog.dispose();
  });
});
