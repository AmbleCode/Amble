import { existsSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import { createStoredAgentTimeline, timelineSchema } from "../../../server/agent/timeline/index.js";
import { openDaemonDatabase, type DaemonDatabase } from "../../../server/database/index.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { ChatArtifactsService, type ArtifactChat } from "./service.js";
import { ChatArtifactStore, chatArtifactsSchema } from "./store.js";
import { createChatArtifactsToolBinding } from "./tool.js";

const AGENT = "agent-1";
const START = Date.parse("2026-12-01T10:00:00.000Z");
const roots: string[] = [];
const databases: DaemonDatabase[] = [];

afterEach(() => {
  for (const database of databases.splice(0)) database.close();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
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
  const root = mkdtempSync(path.join(os.tmpdir(), "chat-artifacts-tool-"));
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
    getChat: async () => chat,
    listChats: async () => [chat],
    retentionDays: () => 5,
    warn: () => undefined,
    now: () => START,
  });
  return { home, cwd, service, timeline };
}

describe("list_chat_artifacts tool results after deletion", () => {
  it("reports a person-removed artifact as removed without failing", async () => {
    const h = await setup();
    writeFileSync(path.join(h.cwd, "report.pdf"), "report bytes");
    await h.timeline.open({ agentId: AGENT });
    await h.timeline.append({ agentId: AGENT }, [
      { item: write("report.pdf"), provider: "claude", timestamp: new Date(START).toISOString() },
    ]);
    const [entry] = (await h.service.list(AGENT)).artifacts;
    await h.service.remove(AGENT, entry!.id);

    const result = await createChatArtifactsToolBinding({
      service: h.service,
      callerAgentId: AGENT,
    }).handler({});
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      total: 0,
      artifacts: [],
      removed: [{ name: "report.pdf", availability: "removed" }],
    });
  });

  it("reports a missing file or copy as removed, not as an error", async () => {
    const h = await setup();
    const original = path.join(h.cwd, "report.pdf");
    writeFileSync(original, "report bytes");
    await h.timeline.open({ agentId: AGENT });
    await h.timeline.append({ agentId: AGENT }, [
      { item: write("report.pdf"), provider: "claude", timestamp: new Date(START).toISOString() },
    ]);
    await h.service.list(AGENT);
    unlinkSync(original);
    rmSync(path.join(h.home, "chat-artifacts"), { recursive: true, force: true });
    expect(existsSync(path.join(h.home, "chat-artifacts"))).toBe(false);

    const result = await createChatArtifactsToolBinding({
      service: h.service,
      callerAgentId: AGENT,
    }).handler({});
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      total: 1,
      artifacts: [{ name: "report.pdf", availability: "removed" }],
    });
  });

  it("returns a calm unavailable result when the record read fails, and works again later", async () => {
    let fail = true;
    const result = await createChatArtifactsToolBinding({
      service: {
        list: async () => {
          if (fail) throw new Error("database locked");
          return {
            artifacts: [
              {
                id: "generated:/repo/later.md",
                source: "agent",
                tier: "deliverable",
                label: "later.md",
                path: "/repo/later.md",
                mimeType: "text/markdown",
                size: 4,
                capturedAt: START,
                availability: "original",
              },
            ],
            cwd: "/repo",
          };
        },
        removed: async () => [],
      },
      callerAgentId: AGENT,
    }).handler({});
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      total: 0,
      artifacts: [],
      message: "This chat's artifacts are no longer available.",
    });

    fail = false;
    const later = await createChatArtifactsToolBinding({
      service: {
        list: async () => ({
          artifacts: [
            {
              id: "generated:/repo/later.md",
              source: "agent",
              tier: "deliverable",
              label: "later.md",
              path: "/repo/later.md",
              mimeType: "text/markdown",
              size: 4,
              capturedAt: START,
              availability: "original",
            },
          ],
          cwd: "/repo",
        }),
        removed: async () => [],
      },
      callerAgentId: AGENT,
    }).handler({});
    expect(later.structuredContent).toMatchObject({
      total: 1,
      artifacts: [{ name: "later.md", availability: "original" }],
    });
  });
});
