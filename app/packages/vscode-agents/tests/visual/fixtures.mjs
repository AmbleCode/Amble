// Realistic ViewState fixtures. Shapes follow app/packages/vscode/src/contracts.ts and view/index.ts.
const ws = [
  { id: "w1", projectId: "p", name: "amble-studio", status: "ready" },
  {
    id: "w2",
    projectId: "p",
    name: "marketing-site-with-a-very-long-workspace-name",
    status: "ready",
  },
];
const providers = [
  { id: "claude", available: true },
  { id: "codex", available: true },
  { id: "opencode", available: false },
];
const perm = {
  id: "perm1",
  name: "Bash",
  kind: "tool",
  title: "Run `pnpm test --filter @amble/app` in /workspace/amble-studio",
  actions: [
    { id: "allow", label: "Allow", behavior: "allow" },
    { id: "deny", label: "Deny", behavior: "deny" },
  ],
};
const agents = [
  {
    id: "a1",
    workspaceId: "w1",
    name: "Refactor connection layer",
    provider: "claude",
    status: "running",
    model: "claude-opus-5-5",
    permissions: [],
    modelUpdateSupported: true,
    availableModes: [
      { id: "default", label: "Default" },
      { id: "plan", label: "Plan" },
    ],
    currentModeId: "default",
    thinkingUpdateSupported: true,
  },
  {
    id: "a2",
    workspaceId: "w1",
    name: "Fix flaky relay reconnect test",
    provider: "codex",
    status: "idle",
    model: "gpt-6.1",
    permissions: [perm],
  },
  {
    id: "a3",
    workspaceId: "w2",
    name: "Investigate the intermittent failure of the marketing site deploy preview pipeline on Windows runners",
    provider: "claude",
    status: "idle",
    model: null,
    permissions: [],
  },
  {
    id: "a4",
    workspaceId: null,
    name: "Scratch",
    provider: "codex",
    status: "error",
    model: "gpt-6.1",
    permissions: [],
  },
  {
    id: "a5",
    workspaceId: "w1",
    name: "Old migration",
    provider: "claude",
    status: "idle",
    model: "claude-opus-5-5",
    permissions: [],
    archivedAt: "2026-10-01",
  },
];
const rows = [
  {
    seq: 1,
    kind: "user_message",
    text: "Please refactor the connection layer so it reuses one relay socket per host.",
  },
  {
    seq: 2,
    kind: "reasoning",
    text: "Reading connection-api and the relay client to find where sockets are created.",
  },
  { seq: 3, kind: "tool_call", text: "Read app/packages/vscode/src/connection-api/index.ts" },
  {
    seq: 4,
    kind: "assistant_message",
    text: "I found three places that open a socket. I will consolidate them behind a single `HostSocket` owner and update the tests.\n\n1. Create the owner\n2. Migrate callers\n3. Delete the old path",
  },
  { seq: 5, kind: "user_message", text: "Sounds good, go ahead." },
  { seq: 6, kind: "assistant_message", text: "Working on step 1 now." },
];
const catalog = {
  claude: {
    status: "ready",
    stale: false,
    models: [
      { id: "claude-opus-5-5", label: "Claude Opus 5.5" },
      { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
      { id: "claude-haiku-5", label: "Claude Haiku 5" },
    ],
  },
};
const base = {
  connection: "online",
  allAgents: true,
  workspaces: ws,
  providers,
  agents,
  busy: false,
};
const online = { selected: true, scopeKey: "host-a", label: "Jon's Desktop" };
const orch = {
  enabled: true,
  maxWorkers: 4,
  maxWorkersSupported: true,
  orchestrator: { provider: "claude", model: "claude-opus-5-5" },
  subAgents: [
    { provider: "codex", model: "gpt-6.1" },
    { provider: "", model: "" },
  ],
};
const chatState = (id, hasOlder) => ({
  ...base,
  selectedAgentId: id,
  timeline: { agentId: id, epoch: "e", rows, hasOlder },
});
const empty = { agents: [], providers: [], workspaces: [] };
const errCatalog = { claude: { status: "error", stale: false, models: [] } };

// steps: {host} | {state} | {click} | {select:[sel,val]}
export const fixtures = {
  "a-offline": {
    steps: [{ host: { selected: false } }, { state: { connection: "offline", ...empty } }],
  },
  "a2-denied": {
    steps: [
      { host: online },
      {
        state: {
          connection: "denied",
          detail: "This host did not authorize this device.",
          ...empty,
        },
      },
    ],
  },
  "b-list": { steps: [{ host: online }, { state: { ...base } }] },
  "c-chat": {
    steps: [
      { host: online },
      { state: chatState("a2", true) },
      { click: "#agents .agent-row:nth-child(2) button" },
    ],
  },
  "c2-chat-running": {
    steps: [
      { host: online },
      { state: chatState("a1", false) },
      { click: "#agents .agent-row:nth-child(1) button" },
    ],
  },
  "d-new": { steps: [{ host: online }, { state: { ...base } }, { click: "#new" }] },
  "e-picker": {
    steps: [
      { host: online },
      { state: { ...base, catalogs: catalog } },
      { click: "#new" },
      { select: ["#new-workspace", "w1"] },
      { select: ["#new-provider", "claude"] },
      { click: "#new-model" },
      { state: { ...base, catalogs: catalog } },
    ],
  },
  "e2-picker-error": {
    steps: [
      { host: online },
      { state: { ...base, catalogs: errCatalog } },
      { click: "#new" },
      { select: ["#new-provider", "claude"] },
      { click: "#new-model" },
      { state: { ...base, catalogs: errCatalog } },
    ],
  },
  "f-orch": {
    steps: [
      { host: online },
      { state: { ...base, orchestration: orch, orchestrationStatus: "ready" } },
      { click: "#orchestration" },
      { state: { ...base, orchestration: orch, orchestrationStatus: "ready" } },
    ],
  },
  "g-noproviders": {
    steps: [
      { host: online },
      { state: { ...base, providers: [], agents: [] } },
      { click: "#new" },
    ],
  },
  "g2-providers-unavailable": {
    steps: [
      { host: online },
      {
        state: {
          ...base,
          providers: [
            { id: "claude", available: false },
            { id: "codex", available: false },
          ],
        },
      },
      { click: "#new" },
    ],
  },
  "h-empty": { steps: [{ host: online }, { state: { ...base, agents: [] } }] },
  "i-connecting": {
    steps: [{ host: online }, { state: { ...base, connection: "connecting", ...empty } }],
  },
  "j-model-info": {
    steps: [
      { host: online },
      { state: chatState("a1", false) },
      { click: "#agents .agent-row:nth-child(1) button" },
      { click: "#model-details" },
    ],
  },
};
