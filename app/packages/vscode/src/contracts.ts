/** Input only: store the password with VS Code SecretStorage, never in webview state. */
export interface HostConnectionInput {
  url: string;
  password?: string;
  /** Local inputs are admitted only by the parent-owned explicit home resolver. */
  local?: { home: string; socketPath: string; listen: string };
  /** Node-only, already admitted encrypted owner route; never a webview DTO. */
  admitted?: { serverId: string; createTransport(): import("@getpaseo/client").DaemonTransport };
}
export type HostStatus = "disconnected" | "connecting" | "connected" | "disposed";
export interface HostState {
  status: HostStatus;
}
export interface ProjectDto {
  id: string;
  name: string;
}
export interface WorkspaceDto {
  id: string;
  projectId: string;
  name: string;
  status: string;
}
export interface ProviderDto {
  id: string;
  available: boolean;
}
export interface ModelDto {
  id: string;
  label: string;
  thinkingOptions?: Array<{ id: string; label: string }>;
}
export type AgentSettingChange =
  | { setting: "model" | "thinking"; value: string | null }
  | { setting: "mode"; value: string };
export interface PermissionDto {
  id: string;
  name: string;
  kind: string;
  title?: string;
  actions: Array<{ id: string; label: string; behavior: "allow" | "deny" }>;
}
export interface AgentDto {
  id: string;
  workspaceId: string | null;
  name: string;
  provider: string;
  status: string;
  /** Host-confirmed model ID. Null/absent means unknown, never a guessed default. */
  model?: string | null;
  /** Existing host operation is available; the provider still validates and may reject the ID. */
  modelUpdateSupported?: boolean;
  currentModeId?: string | null;
  availableModes?: Array<{ id: string; label: string }>;
  thinkingOptionId?: string | null;
  thinkingUpdateSupported?: boolean;
  settingNotice?: string;
  permissions: PermissionDto[];
  archivedAt?: string;
}
export interface OrchestrationModelDto {
  provider: string;
  model: string;
}
export interface OrchestrationDto {
  enabled: boolean;
  maxWorkers?: number;
  orchestrator: OrchestrationModelDto | null;
  subAgents: OrchestrationModelDto[];
  maxWorkersSupported?: boolean;
}
export type OrchestrationPatchDto = Partial<OrchestrationDto>;
export interface TimelineRowDto {
  seq: number;
  kind: string;
  text: string;
}
export interface TimelineDto {
  agentId: string;
  epoch: string;
  rows: TimelineRowDto[];
  hasOlder: boolean;
}
export type HostEvent =
  | { type: "state"; state: HostState }
  | { type: "timeline"; timeline: TimelineDto }
  | { type: "agent"; agent: AgentDto }
  | { type: "agentRemoved"; agentId: string }
  | { type: "error"; code: string; message: string };
export interface CreateAgentInput {
  workspaceId: string;
  provider: string;
  model: string;
  title?: string;
  prompt?: string;
}
/** Errors contain fixed safe messages and a code; callers must not show raw SDK failures. */
export interface HostService {
  getState(): HostState;
  subscribe(listener: (event: HostEvent) => void): () => void;
  connect(input: HostConnectionInput): Promise<void>;
  reconnect(): Promise<void>;
  disconnect(): Promise<void>;
  dispose(): Promise<void>;
  listProjects(): Promise<ProjectDto[]>;
  listWorkspaces(projectId?: string): Promise<WorkspaceDto[]>;
  listProviders(): Promise<ProviderDto[]>;
  listModels(providerId: string): Promise<ModelDto[]>;
  listAgents(workspaceId?: string): Promise<AgentDto[]>;
  createAgent(input: CreateAgentInput): Promise<AgentDto>;
  selectAgent(agentId: string | null): Promise<TimelineDto | null>;
  loadOlderHistory(): Promise<TimelineDto>;
  send(agentId: string, text: string): Promise<void>;
  stop(agentId: string): Promise<void>;
  updateAgentSetting?(agentId: string, change: AgentSettingChange): Promise<AgentDto>;
  archiveAgent?(agentId: string): Promise<void>;
  getOrchestration?(): Promise<OrchestrationDto>;
  updateOrchestration?(patch: OrchestrationPatchDto): Promise<OrchestrationDto>;
  respondToPermission(agentId: string, requestId: string, actionId: string): Promise<void>;
}
