import { existsSync, mkdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import { createStoredAgentTimeline, timelineSchema } from "../../../server/agent/timeline/index.js";
import { openDaemonDatabase, type DaemonDatabase } from "../../../server/database/index.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { ChatArtifactsService, type ArtifactChat } from "./service.js";
import { ChatArtifactStore, chatArtifactsSchema } from "./store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const AGENT = "agent-1";
const START = Date.parse("2026-12-01T10:00:00.000Z");

const roots: string[] = [];
const databases: DaemonDatabase[] = [];

afterEach(() => {
  for (const database of databases.splice(0)) database.close();
  for (const root of roots.splice(0)) removeTempDirSync(root);
});

const write = (filePath: string): AgentTimelineItem => ({
  type: "tool_call",
  callId: `call-${filePath}`,
  name: "Write",
  status: "completed",
  error: null,
  detail: { type: "write", filePath },
});

async function setup() {
  const root = createTempDirSync("chat-artifacts-deletion-", { cleanup: "manual" });
  roots.push(root);
  const home = path.join(root, "home");
  const cwd = path.join(root, "project");
  const temporary = path.join(root, "temporary");
  for (const directory of [home, cwd, temporary]) mkdirSync(directory);
  const chat: ArtifactChat = {
    id: AGENT,
    cwd,
    archivedAt: null,
    internal: false,
    labels: {},
  };
  const state = { chat };
  const database = openDaemonDatabase({
    path: path.join(home, "paseo.db"),
    modules: [timelineSchema, chatArtifactsSchema],
    logger: createTestLogger(),
  });
  databases.push(database);
  const timeline = createStoredAgentTimeline(database);
  const service = new ChatArtifactsService({
    hostHome: home,
    temporaryDirectory: temporary,
    store: new ChatArtifactStore(database),
    timeline,
    getChat: async () => state.chat,
    listChats: async () => [state.chat],
    retentionDays: () => 5,
    warn: () => undefined,
    now: () => START,
  });
  return { home, cwd, service, timeline, state };
}

describe("chat artifact deletion safety", () => {
  it("reports missing originals and missing copies instead of throwing", async () => {
    const h = await setup();
    const original = path.join(h.cwd, "report.pdf");
    writeFileSync(original, "report bytes");
    await h.timeline.open({ agentId: AGENT });
    await h.timeline.append({ agentId: AGENT }, [
      { item: write("report.pdf"), provider: "claude", timestamp: new Date(START).toISOString() },
    ]);
    expect((await h.service.list(AGENT)).artifacts).toHaveLength(1);

    // The file is deleted on disk outside Amble: the entry stays listed as missing.
    unlinkSync(original);
    const [entry] = (await h.service.list(AGENT)).artifacts;
    expect(entry).toMatchObject({ label: "report.pdf" });
    const copyPath = entry!.copyPath!;
    expect(entry!.availability).toBe("copy");
    expect(existsSync(copyPath)).toBe(true);

    // The host's copy is also deleted: listing still works and reports the item as missing.
    removeTempDirSync(path.join(h.home, "chat-artifacts"));
    rmSync(copyPath, { force: true });
    const missing = await h.service.list(AGENT);
    expect(missing.artifacts[0]).toMatchObject({
      label: "report.pdf",
      availability: "missing",
    });
    expect(missing.artifacts[0]!.copyPath).toBeUndefined();
    expect(existsSync(copyPath)).toBe(false);
  });

  it("records a removed entry so tools can report it without breaking later turns", async () => {
    const h = await setup();
    const original = path.join(h.cwd, "report.pdf");
    writeFileSync(original, "report bytes");
    await h.timeline.open({ agentId: AGENT });
    await h.timeline.append({ agentId: AGENT }, [
      { item: write("report.pdf"), provider: "claude", timestamp: new Date(START).toISOString() },
    ]);
    const [entry] = (await h.service.list(AGENT)).artifacts;
    await h.service.remove(AGENT, entry!.id);
    expect((await h.service.list(AGENT)).artifacts).toEqual([]);
    expect((await h.service.removed(AGENT)).map((record) => record.label)).toEqual(["report.pdf"]);
    expect(existsSync(original)).toBe(true);

    // A later list keeps working normally.
    writeFileSync(path.join(h.cwd, "later.md"), "later");
    await h.timeline.append({ agentId: AGENT }, [
      {
        item: write("later.md"),
        provider: "claude",
        timestamp: new Date(START + 60_000).toISOString(),
      },
    ]);
    expect((await h.service.list(AGENT)).artifacts.map((item) => item.label)).toContain("later.md");
  });

  it("survives a deletion while listing and a delete request for an already-gone item", async () => {
    const h = await setup();
    const original = path.join(h.cwd, "report.pdf");
    writeFileSync(original, "report bytes");
    await h.timeline.open({ agentId: AGENT });
    await h.timeline.append({ agentId: AGENT }, [
      { item: write("report.pdf"), provider: "claude", timestamp: new Date(START).toISOString() },
    ]);
    await h.service.list(AGENT);
    const [listing, deleting] = await Promise.all([h.service.list(AGENT), h.service.remove(AGENT)]);
    expect(listing.artifacts.length).toBeLessThanOrEqual(1);
    expect(deleting.artifacts).toEqual([]);
    expect((await h.service.list(AGENT)).artifacts).toEqual([]);
    await expect(h.service.remove(AGENT, "missing-id")).resolves.toEqual({
      artifacts: [],
      cwd: h.cwd,
    });
    expect((await h.service.list(AGENT)).artifacts).toEqual([]);
  });
});
