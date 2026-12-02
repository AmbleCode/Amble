import { expect, test, vi } from "vitest";
import { createBotsKnowledgeHost } from "./index.js";
import type { BotsKnowledgeAccess } from "../knowledge/index.js";
import type { BotsPagesService } from "../pages/index.js";

function fixture() {
  let allowed = true;
  const item = {
    id: "agents:writing",
    projectId: "project-one",
    name: "Writing",
    revision: "a".repeat(64),
    editable: true,
    content: "# Existing definition",
    description: "",
    source: "project" as const,
    scope: "project" as const,
    providers: [],
    installed: true,
    removable: true,
    files: [],
  };
  const catalog = {
    listCatalog: vi.fn(async () => [item]),
    readCatalog: vi.fn(async () => item),
    saveCatalog: vi.fn(async () => ({ status: "saved" as const, detail: item })),
  };
  const pages = { execute: vi.fn() } as unknown as BotsPagesService;
  const host = createBotsKnowledgeHost({
    directory: "unused-song-test-no-io",
    pages,
    authorizeAgent: async (agentId) => allowed && agentId === "agent-one",
    readThreadStamp: async () => ({ epoch: "epoch", sequence: 0 }),
    skills: catalog,
    resolveAgentProject: async () => ({
      projectId: "project-one",
      projectName: "Project",
      rootPath: "unused",
    }),
  });
  const access: BotsKnowledgeAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => allowed,
    authorizeAgent: async (agentId) => allowed && agentId === "agent-one",
  };
  return {
    host,
    access,
    catalog,
    item,
    revoke: () => {
      allowed = false;
    },
  };
}

test("exposes only editable canonical-project skills and rejects another project before catalog access", async () => {
  const f = fixture();
  const listed = await f.host.skills!.list(f.access, "agent-one");
  expect(listed).toEqual([
    { id: "agents:writing", projectId: "project-one", name: "Writing", revision: "a".repeat(64) },
  ]);
  await expect(
    f.host.skills!.read(f.access, "agent-one", "agents:writing", "other-project"),
  ).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
  expect(f.catalog.readCatalog).not.toHaveBeenCalled();
});

test("catalog writes require owner review authority and retain actual CAS revisions", async () => {
  const f = fixture();
  await expect(
    f.host.skills!.save(
      { ...f.access, actor: "agent", agentId: "agent-one" },
      "agent-one",
      "agents:writing",
      "# Reviewed definition",
      "a".repeat(64),
      "project-one",
    ),
  ).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
  expect(f.catalog.saveCatalog).not.toHaveBeenCalled();
  const saved = await f.host.skills!.save(
    f.access,
    "agent-one",
    "agents:writing",
    "# Reviewed definition",
    "a".repeat(64),
    "project-one",
  );
  expect(saved).toEqual({ status: "saved", revision: "a".repeat(64) });
  expect(f.catalog.saveCatalog).toHaveBeenCalledWith(
    "agents:writing",
    "# Reviewed definition",
    "a".repeat(64),
    expect.objectContaining({ projectId: "project-one" }),
  );
});

test("revocation fences outgoing catalog data and the canonical agent tool port", async () => {
  const f = fixture();
  const access = await f.host.tools.resolveAccess("agent-one");
  expect(access?.actor).toBe("agent");
  f.catalog.readCatalog.mockImplementationOnce(async () => {
    f.revoke();
    return f.item;
  });
  await expect(
    f.host.skills!.read(f.access, "agent-one", "agents:writing", "project-one"),
  ).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
  expect(await access?.authorize()).toBe(false);
  expect(await f.host.tools.resolveAccess("agent-one")).toBeNull();
});
