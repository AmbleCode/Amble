/**
 * Writes the saved state the History content-search spec reads: one project, three
 * closed agents and their cached message snapshots. Storage only; no daemon and no
 * provider is started. Usage: seed-history.mts <root>, with AMBLE_HOME under <root>.
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";
import pino from "pino";
import {
  createAgentHistoryCache,
  resolveAgentHistoryCacheIdentity,
} from "../../../../server/src/features/agent-tools/agent-history-cache/index.js";
import { AgentStorage } from "../../../../server/src/server/agent/agent-storage.js";
import { loadConfig } from "../../../../server/src/server/config.js";
import {
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "../../../../server/src/server/workspace-registry.js";

const root = process.argv[2];
if (!root) throw new Error("HISTORY_SEED_ROOT_REQUIRED");
const home = path.join(root, "home");
const projectDirectory = path.join(root, "notes");
const serverId = "srv_history_fixture";
const projectId = "history-project";
const workspaceId = "history-workspace";
// Unlike each other and unlike every name below, so typo-tolerant matching
// cannot cross from one search to another.
const nonce = "quokkamarble";
const hiddenNonce = "violinharbor";

await mkdir(projectDirectory, { recursive: true });
const config = loadConfig(home);
const logger = pino({ level: "silent" });
const now = Date.now();
const minutesAgo = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

const projects = new FileBackedProjectRegistry(
  path.join(home, "projects", "projects.json"),
  logger,
);
await projects.upsert(
  createPersistedProjectRecord({
    projectId,
    rootPath: projectDirectory,
    kind: "non_git",
    displayName: "notes",
    createdAt: minutesAgo(30),
    updatedAt: minutesAgo(30),
  }),
);
const workspaces = new FileBackedWorkspaceRegistry(
  path.join(home, "projects", "workspaces.json"),
  logger,
);
await workspaces.upsert(
  createPersistedWorkspaceRecord({
    workspaceId,
    projectId,
    cwd: projectDirectory,
    kind: "directory",
    displayName: "notes",
    createdAt: minutesAgo(30),
    updatedAt: minutesAgo(30),
  }),
);

const storage = new AgentStorage(config.agentStoragePath, logger);
const cache = createAgentHistoryCache({ directory: path.join(home, "agent-history-cache") });

type CachedItem = Parameters<typeof cache.put>[2]["rows"][number]["item"];

async function seedAgent(id: string, title: string, age: number, items: CachedItem[]) {
  const record = {
    id,
    provider: "codex",
    cwd: projectDirectory,
    workspaceId,
    createdAt: minutesAgo(age + 1),
    updatedAt: minutesAgo(age),
    title,
    labels: {},
    metadata: {},
    lastStatus: "closed" as const,
    persistence: { provider: "codex", sessionId: `${id}-session` },
  };
  await storage.upsert(record);
  if (items.length === 0) return;
  const identity = resolveAgentHistoryCacheIdentity(record, projectId);
  if (!identity) throw new Error("HISTORY_SEED_IDENTITY_UNAVAILABLE");
  const last = items.length;
  await cache.put(id, identity, {
    epoch: `${id}-epoch`,
    direction: "tail",
    reset: false,
    staleCursor: false,
    gap: false,
    window: { minSeq: 1, maxSeq: last, nextSeq: last + 1 },
    hasOlder: false,
    hasNewer: false,
    startSeq: 1,
    endSeq: last,
    rows: items.map((item, index) => {
      const seq = index + 1;
      return {
        seq,
        timestamp: minutesAgo(age),
        item,
        seqStart: seq,
        seqEnd: seq,
        sourceSeqRanges: [{ startSeq: seq, endSeq: seq }],
        collapsed: [],
      };
    }),
  });
}

const metadataAgentId = "history-agent-title";
const cachedAgentId = "history-agent-message";
const traceAgentId = "history-agent-trace";

await seedAgent(metadataAgentId, `${nonce} newer`, 5, []);
await seedAgent(cachedAgentId, "Saved conversation", 10, [
  { type: "user_message", text: "What did the field notes say?" },
  { type: "assistant_message", text: `The reply in the field notes mentions ${nonce}.` },
]);
// Reasoning and tool rows are never searched, so neither word may surface this agent.
await seedAgent(traceAgentId, "Background checks", 15, [
  { type: "reasoning", text: `Considering ${nonce} and ${hiddenNonce}.` },
  {
    type: "tool_call",
    callId: "history-call",
    name: "read_notes",
    status: "completed",
    error: null,
    detail: { type: "plain_text", label: `${nonce} ${hiddenNonce}` },
  },
]);

await cache.flush();
await cache.dispose();

process.stdout.write(
  JSON.stringify({
    root,
    home,
    projectDirectory,
    serverId,
    projectId,
    workspaceId,
    cachedAgentId,
    metadataAgentId,
    traceAgentId,
    nonce,
    hiddenNonce,
    cachedAt: new Date(now).toISOString(),
  }),
);
