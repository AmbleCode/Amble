import { PROJECT_BRIEF_OWNER_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type {
  AgentEngineeringRequest,
  AgentEngineeringResponse,
} from "@getpaseo/protocol/agent-engineering";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { Session } from "../../../server/session.js";
import { OWNER_PERMISSIONS, SessionAuthorization } from "../../../server/authorization/index.js";
import {
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "../../../server/workspace-registry.js";
import {
  createOrchestrationSkills,
  type OrchestrationSkills,
} from "../../../server/orchestration-skills/index.js";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import type { AgentTimelineRow } from "../../../server/agent/agent-manager.js";
import type { StoredAgentRecord } from "../../../server/agent/agent-storage.js";
import {
  createAgentHistoryCache,
  resolveAgentHistoryCacheIdentity,
  type AgentHistoryCache,
} from "../../agent-tools/agent-history-cache/index.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import type { AgentEngineeringRuntimePort } from "./index.js";

interface EngineeringHostDispatch {
  request: AgentEngineeringRequest;
  response: SessionOutboundMessage;
}
interface DeferredHistoryGate {
  started: Promise<void>;
  release(): void;
}
interface HistoryGate extends DeferredHistoryGate {
  entered(): void;
  completion: Promise<void>;
}
interface ColdHistoryFixture {
  makeCold(): Promise<void>;
  cachedTimeline(): Promise<SessionOutboundMessage>;
  readonly storedReads: string[];
  readonly historyLoads: string[];
  readonly providerWakeCalls: string[];
  setStoredScope(patch: Partial<Pick<StoredAgentRecord, "workspaceId" | "cwd">>): void;
  holdStoredRead(): DeferredHistoryGate;
  holdHistoryLoad(): DeferredHistoryGate;
  abortEngineeringLifetime(): void;
}
interface WarmCallerFixture {
  readonly agentId: string;
  readonly workspaceId: string;
  enable(): Promise<void>;
  dispatch(input: AgentEngineeringRequest["input"]): Promise<EngineeringHostDispatch>;
}
function historyGate(): HistoryGate {
  let entered!: () => void;
  let release!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const completion = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { started, completion, entered, release };
}

export interface EngineeringHostFixture {
  host: Session;
  root: string;
  cwd: string;
  scope: Pick<AgentEngineeringRequest, "projectId" | "workspaceId" | "agentId" | "cwd">;
  projects: FileBackedProjectRegistry;
  workspaces: FileBackedWorkspaceRegistry;
  skills: OrchestrationSkills;
  skillPath: string;
  authorization: SessionAuthorization;
  messages: SessionOutboundMessage[];
  emit(message: SessionOutboundMessage): void;
  timelineCalls: string[];
  runtime: AgentEngineeringRuntimePort;
  coldHistory: ColdHistoryFixture;
  warmCaller: WarmCallerFixture;
  request(input: AgentEngineeringRequest["input"]): AgentEngineeringRequest;
  dispatch(input: AgentEngineeringRequest["input"]): Promise<EngineeringHostDispatch>;
  prepare(): Promise<EngineeringHostDispatch>;
  readonly runtimeExecutions: number;
  readonly rows: AgentTimelineRow[];
  setRows(rows: AgentTimelineRow[]): void;
  replaceNativeSession(): void;
  replaceConfig(): void;
  moveRoot(): Promise<void>;
  blockConversation(): Promise<void>;
  asEngineering(response: SessionOutboundMessage): AgentEngineeringResponse;
}

/** Real Session dispatch/registries/catalog, with an inert runtime and no provider. */
export async function engineeringHostFixture(
  onCleanup: (cleanup: () => Promise<void>) => void,
): Promise<EngineeringHostFixture> {
  const root = await mkdtemp(path.join(tmpdir(), "amble-engineering-host-"));
  let cleanupHost: Session | undefined;
  let historyCache: AgentHistoryCache | undefined;
  onCleanup(async () => {
    await cleanupHost?.["engineeringWorkbenchInstance"]?.dispose();
    await historyCache?.dispose();
    if (
      path.dirname(root) !== path.resolve(tmpdir()) ||
      !path.basename(root).startsWith("amble-engineering-host-")
    )
      throw new Error("Fixture cleanup scope");
    await rm(root, { recursive: true, force: true });
  });
  const cwd = path.join(root, "project");
  const targets = {
    sourceDir: path.join(root, "bundle"),
    installDirs: [path.join(root, "agents"), path.join(root, "claude")],
    codexDir: path.join(root, "codex"),
  };
  for (const folder of [
    targets.sourceDir,
    ...targets.installDirs,
    targets.codexDir,
    path.join(cwd, ".agents", "skills", "context"),
    path.join(cwd, ".lyre"),
  ])
    await mkdir(folder, { recursive: true });
  const skillPath = path.join(cwd, ".agents", "skills", "context", "SKILL.md");
  await writeFile(
    skillPath,
    "---\nname: context\ndescription: Context fixture guidance\n---\nRetain drafts and current authority.\n",
  );
  const logger = createTestLogger();
  const projects = new FileBackedProjectRegistry(path.join(root, "projects.json"), logger);
  const workspaces = new FileBackedWorkspaceRegistry(path.join(root, "workspaces.json"), logger);
  const stamp = "2026-10-24T00:00:00.000Z";
  await projects.upsert(
    createPersistedProjectRecord({
      projectId: "project",
      rootPath: cwd,
      kind: "non_git",
      displayName: "Project",
      createdAt: stamp,
      updatedAt: stamp,
    }),
  );
  await workspaces.upsert(
    createPersistedWorkspaceRecord({
      workspaceId: "workspace",
      projectId: "project",
      cwd,
      kind: "directory",
      displayName: "Workspace",
      createdAt: stamp,
      updatedAt: stamp,
    }),
  );
  const skills = createOrchestrationSkills(
    { get: () => ({ skills: { selection: { mode: "all" } } }) } as unknown as DaemonConfigStore,
    () => targets,
  );
  let agent: {
    id: string;
    provider: string;
    workspaceId: string | undefined;
    cwd: string;
    config: { provider: string; model: string };
    session: object;
    persistence: null;
  } = {
    id: "agent",
    provider: "codex",
    workspaceId: "workspace",
    cwd,
    config: { provider: "codex", model: "fixture" },
    session: {},
    persistence: null,
  };
  let metadataLoaded = true;
  let caller: typeof agent | undefined;
  let stored: StoredAgentRecord = {
    id: agent.id,
    metadata: {},
    provider: "codex",
    workspaceId: "workspace",
    cwd,
    createdAt: stamp,
    updatedAt: stamp,
    labels: {},
    title: "Cached conversation",
    lastStatus: "closed",
    config: { model: "fixture" },
    persistence: { provider: "codex", sessionId: "stored-native-session" },
  };
  const storedReads: string[] = [];
  const historyLoads: string[] = [];
  const providerWakeCalls: string[] = [];
  let storedReadGate: HistoryGate | undefined;
  let inertLoadGate: HistoryGate | undefined;
  const readStored = async (id: string) => {
    storedReads.push(id);
    const record = id === stored.id ? { ...stored } : null;
    const gate = storedReadGate;
    storedReadGate = undefined;
    if (gate) {
      gate.entered();
      await gate.completion;
    }
    return record;
  };
  const loadStoredAgentHistory = async (id: string) => {
    historyLoads.push(id);
    if (id !== stored.id) throw new Error("Missing stored fixture agent");
    const gate = inertLoadGate;
    inertLoadGate = undefined;
    if (gate) {
      gate.entered();
      await gate.completion;
    }
    agent = { ...agent, workspaceId: stored.workspaceId, cwd: stored.cwd };
    metadataLoaded = true;
    return { ...agent };
  };
  const providerWake = (operation: string): never => {
    providerWakeCalls.push(operation);
    throw new Error("Unexpected provider wake: " + operation);
  };
  const getAgent = (id: string) => {
    if (metadataLoaded && id === agent.id) return { ...agent };
    if (caller && id === caller.id) return { ...caller };
    return undefined;
  };
  const listAgents = () => {
    const agents = metadataLoaded ? [{ ...agent }] : [];
    if (caller) agents.push({ ...caller });
    return agents;
  };
  let rows: AgentTimelineRow[] = [
    {
      seq: 1,
      timestamp: stamp,
      turnId: "turn",
      item: {
        type: "user_message",
        messageId: "message",
        text: "Keep the correction from this selected message.",
      },
    },
  ];
  const timelineCalls: string[] = [];
  const timeline = async (id: string) => {
    timelineCalls.push(id);
    return { epoch: "timeline-epoch", sequence: rows.at(-1)?.seq ?? 0, rows };
  };
  const messages: SessionOutboundMessage[] = [];
  const emit = (message: SessionOutboundMessage) => {
    messages.push(message);
  };
  const authorization = new SessionAuthorization(OWNER_PERMISSIONS);
  let runtimeExecutions = 0;
  const runtime = {
    execute: async () => {
      runtimeExecutions++;
      throw new Error("Unused fixture runtime");
    },
    assertResponseCurrent: async () => {},
    responseCurrent: async () => true,
    dispose() {},
  };
  const host: Session = Object.assign(Object.create(Session.prototype) as Session, {
    authorization,
    isCleanedUp: false,
    // The real Session placement guard: registry mutations retire captured authority.
    placementIdentities: new Map<string, string | null>(),
    placementSubscriptions: null,
    projectRegistry: projects,
    workspaceRegistry: workspaces,
    orchestrationSkills: skills,
    engineeringLearning: new WeakMap(),
    engineeringRuntimes: new Map(),
    engineeringLifetime: new AbortController(),
    sessionLogger: logger,
    agentStorage: { get: readStored },
    agentManager: {
      getAgent,
      listAgents,
      getRegisteredProviderIds: () => ["codex"],
      loadStoredAgentHistory,
      resumeAgentFromPersistence: () => providerWake("resumeAgentFromPersistence"),
      ensureAgentInteractive: () => providerWake("ensureAgentInteractive"),
      createAgent: () => providerWake("createAgent"),
      hydrateTimelineFromProvider: () => providerWake("hydrateTimelineFromProvider"),
      readCommittedTimeline: timeline,
      getBotRunIdentity: () => null,
      getAgentBackgroundWorkSummary: () => undefined,
      getAgentWaitingOn: () => 0,
      effectiveOptionsFor: (_provider: string, own: unknown) => own ?? {},
    },
    engineeringRuntime: () => runtime,
    delivery: { requestSignal: undefined },
    emit,
    emitForSource: emit,
  });
  cleanupHost = host;
  Object.assign(host["engineeringWorkbench"], { engineeringRuntime: () => runtime });
  const scope = { projectId: "project", workspaceId: "workspace", agentId: "agent", cwd };
  let next = 0;
  const request = (input: AgentEngineeringRequest["input"]): AgentEngineeringRequest => ({
    type: "workspace.engineering.request",
    requestId: `request-${++next}`,
    ...scope,
    input,
  });
  async function dispatchRequest(message: AgentEngineeringRequest) {
    const before = messages.length;
    await host["engineeringWorkbench"].dispatch(message);
    return { request: message, response: messages[before] };
  }
  const dispatch = (input: AgentEngineeringRequest["input"]) => dispatchRequest(request(input));
  const prepare = () =>
    dispatch({
      action: "context.prepare",
      request: {
        objective: "Retain context",
        mode: "manual",
        selectedIds: ["project:project:agents%3Acontext"],
        excludedIds: [],
      },
    });
  return {
    host,
    root,
    cwd,
    scope,
    projects,
    workspaces,
    skills,
    skillPath,
    authorization,
    messages,
    emit,
    timelineCalls,
    runtime,
    coldHistory: {
      storedReads,
      historyLoads,
      providerWakeCalls,
      async makeCold() {
        metadataLoaded = false;
        historyCache ??= createAgentHistoryCache({ directory: path.join(root, "history-cache") });
        const identity = resolveAgentHistoryCacheIdentity(stored, "project");
        if (!identity) throw new Error("Missing cached fixture identity");
        await historyCache.put(stored.id, identity, {
          direction: "tail",
          epoch: "cached-timeline-epoch",
          reset: false,
          staleCursor: false,
          gap: false,
          window: { minSeq: 1, maxSeq: 1, nextSeq: 2 },
          retirements: [],
          retirementCount: 0,
          activeSegmentStartSeq: 0,
          startSeq: 1,
          endSeq: 1,
          hasOlder: false,
          hasNewer: false,
          rows: rows.map((row) => ({
            seq: row.seq,
            seqStart: row.seq,
            seqEnd: row.seq,
            sourceSeqRanges: [{ startSeq: row.seq, endSeq: row.seq }],
            collapsed: [],
            timestamp: row.timestamp,
            item: row.item,
          })),
        });
        Object.assign(host, { agentHistoryCache: historyCache });
      },
      async cachedTimeline() {
        const before = messages.length;
        await host["handleFetchAgentTimelineRequest"]({
          type: "fetch_agent_timeline_request",
          agentId: stored.id,
          requestId: "cached-tail",
          direction: "tail",
          preferCached: true,
        });
        const response = messages[before];
        if (!response) throw new Error("Missing cached timeline fixture response");
        return response;
      },
      setStoredScope(patch) {
        stored = { ...stored, ...patch };
      },
      holdStoredRead() {
        const gate = historyGate();
        storedReadGate = gate;
        return gate;
      },
      holdHistoryLoad() {
        const gate = historyGate();
        inertLoadGate = gate;
        return gate;
      },
      abortEngineeringLifetime() {
        host["engineeringWorkbench"]["engineeringLifetime"].abort();
      },
    },
    warmCaller: {
      agentId: "caller",
      workspaceId: "caller-workspace",
      async enable() {
        await workspaces.upsert(
          createPersistedWorkspaceRecord({
            workspaceId: "caller-workspace",
            projectId: "project",
            cwd,
            kind: "directory",
            displayName: "Caller workspace",
            createdAt: stamp,
            updatedAt: stamp,
          }),
        );
        caller = {
          ...agent,
          id: "caller",
          workspaceId: "caller-workspace",
          cwd,
          config: { ...agent.config },
          session: {},
        };
      },
      dispatch(input) {
        if (!caller?.workspaceId) throw new Error("Warm caller fixture not enabled");
        return dispatchRequest({
          ...request(input),
          agentId: caller.id,
          workspaceId: caller.workspaceId,
          cwd: caller.cwd,
        });
      },
    },
    request,
    dispatch,
    prepare,
    get runtimeExecutions() {
      return runtimeExecutions;
    },
    get rows() {
      return rows;
    },
    setRows(nextRows: AgentTimelineRow[]) {
      rows = nextRows;
    },
    replaceNativeSession() {
      agent = { ...agent, session: {} };
    },
    replaceConfig() {
      agent = { ...agent, config: { ...agent.config } };
    },
    async moveRoot() {
      await projects.update("project", (row) => ({ ...row, rootPath: path.join(root, "moved") }));
    },
    async blockConversation() {
      await writeFile(
        path.join(cwd, ".lyre", "project-brief.json"),
        JSON.stringify({
          owner: PROJECT_BRIEF_OWNER_EMIT,
          version: 1,
          recall: true,
          decisions: [],
          documents: [],
          blockedConversations: ["agent"],
        }),
      );
    },
    asEngineering(response: SessionOutboundMessage): AgentEngineeringResponse {
      if (response.type !== "workspace.engineering.response")
        throw new Error(`Expected engineering response: ${JSON.stringify(response)}`);
      return response;
    },
  };
}
