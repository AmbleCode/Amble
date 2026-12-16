// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type {
  AgentMode,
  AgentModelDefinition,
  AgentProvider,
  ProviderSnapshotEntry,
} from "@getpaseo/protocol/agent-types";
import type {
  ScheduleCadence,
  ScheduleRunOn,
  ScheduleSummary,
} from "@getpaseo/protocol/schedule/types";
import type { MaterializedAgentProfile } from "@/agent-profiles";
import type { FormPreferences } from "@/create-agent-preferences/preferences";
// COMPAT(taskMode): saved schedules may carry task-mode guidance in their prompt.
import { parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import { formatThinkingOptionLabel } from "@/agent-controls/labels";
import {
  buildSelectableProviderSelectorProviders,
  filterHiddenModelRows,
  type ProviderSelectorProvider,
} from "@/provider-selection/provider-selection";
import { isModelHidden, useModelVisibilityStore } from "@/stores/model-visibility-store";
import { filterSelectableModels, findModelByReference } from "@/provider-selection/model-catalog";
import {
  buildProviderDefinitionMapForStatuses,
  findThinkingOptionReplacement,
  INITIAL_USER_MODIFIED,
  RESOLVABLE_PROVIDER_STATUSES,
  resolveDefaultModelId,
  resolveFormStateFromProviderModels,
  resolveThinkingOptionId,
  type FormInitialValues,
  type FormState,
  type ProviderModelsByProvider,
  type UserModifiedFields,
} from "@/provider-selection/resolve-agent-form";
import { buildProviderDefinitions } from "@/utils/provider-definitions";
import { shortenPath } from "@/utils/shorten-path";
import {
  normalizeScheduleFormCadence,
  type NormalizedScheduleCadence,
} from "./schedule-cadence-options";
import {
  PROJECT_OPTION_PREFIX,
  type ScheduleProjectTarget,
  type ScheduleProjectWorkspace,
} from "./schedule-project-targets";

export interface ScheduleFormDisplay {
  label: string;
  description?: string;
}

export interface ScheduleFormHost {
  serverId: string;
  label: string;
  supportsWorkspaceMultiplicity?: boolean;
  /** COMPAT(botRunTarget): this host understands a scheduled run's placement. */
  supportsBotRunTarget?: boolean;
}

/** One host agent the create flow can target, as an existing-agent run. */
export interface ScheduleFormAgentOption {
  id: string;
  serverId: string;
  workspaceId?: string | null;
  label: string;
  provider: AgentProvider;
}

export type ScheduleAgentTargetChoice = { kind: "new-agent" } | { kind: "agent"; agentId: string };

/** Explicit conversation context supplied by another feature; never starts a run. */
export interface InitialScheduleAgentTarget {
  serverId: string;
  workspaceId: string;
  agentId: string;
  prompt?: string;
}

/** Seeds task content only; target, provider and permissions use their existing owners. */
export interface InitialScheduleDraft {
  name: string;
  prompt: string;
  cadence: ScheduleCadence;
}

export interface ScheduleFormSnapshot {
  mode: "create" | "edit";
  schedule?: ScheduleSummary & { serverId?: string; serverName?: string };
  hosts: readonly ScheduleFormHost[];
  defaults: {
    serverId?: string | null;
    initialAgentTarget?: InitialScheduleAgentTarget;
    initialDraft?: InitialScheduleDraft;
    projectTargets: readonly ScheduleProjectTarget[];
    preferences?: FormPreferences;
    timezone?: string;
  };
}

export interface ScheduleFormProviderSnapshot {
  entries: ProviderSnapshotEntry[];
}

export interface ScheduleDisclosureState {
  showProjectField: boolean;
  showWorkspaceField: boolean;
  showModelField: boolean;
  showThinkingField: boolean;
  showModeField: boolean;
  showIsolationField: boolean;
  showArchiveOnFinishField: boolean;
  /** Create only: the new-agent / existing-agent target choice. */
  showAgentTargetField: boolean;
}

export interface ScheduleProviderSnapshotRequest {
  serverId: string;
  cwd: string;
}

export interface ScheduleFormProjectOption {
  id: string;
  value: string;
  label: string;
  testID: string;
}

export interface ScheduleFormWorkspaceOption {
  id: string;
  value: string;
  label: string;
  testID: string;
  /** Absolute directory this workspace targets as the run's cwd. */
  directory: string;
}

export type ScheduleFormTargetKind = "agent" | "new-agent";
type CronCadence = Extract<ScheduleCadence, { type: "cron" }>;
type ProviderResolutionStatus = "idle" | "pending" | "complete";

export interface ScheduleFormState {
  mode: "create" | "edit";
  targetKind: ScheduleFormTargetKind;
  name: string;
  prompt: string;
  /** Edit only: the prompt text differs from the saved task. */
  promptChanged: boolean;
  /** Edit only: the name differs from the saved one. */
  nameChanged: boolean;
  maxRuns: string;
  /** Id of the schedule whose last result this one starts from; empty for none. */
  contextFrom: string;
  cadence: ScheduleCadence;
  submitCadence: CronCadence | undefined;
  /** COMPAT(botRunTarget): where this Bot run happens; absent in old records is local. */
  runOn: ScheduleRunOn;
  hosts: ScheduleFormHost[];
  /** Existing agents on the selected host, in directory order. */
  agentOptions: ScheduleFormAgentOption[];
  projectOptions: ScheduleFormProjectOption[];
  selectedServerId: string | null;
  selectedAgentId: string;
  selectedProvider: AgentProvider | null;
  selectedModel: string;
  selectedMode: string;
  selectedThinkingOptionId: string;
  workingDir: string;
  projectDisplay: ScheduleFormDisplay | null;
  selectedProjectOptionId: string;
  workspaceOptions: ScheduleFormWorkspaceOption[];
  selectedWorkspaceId: string;
  selectedWorkspaceDisplay: ScheduleFormDisplay | null;
  /** Directory the schedule run targets. Falls back to the project root. */
  submitCwd: string;
  selectedModelDisplay: ScheduleFormDisplay | null;
  selectedModeDisplay: ScheduleFormDisplay;
  selectedThinkingDisplay: ScheduleFormDisplay | null;
  modelSelectorProviders: ProviderSelectorProvider[];
  modeOptions: AgentMode[];
  availableThinkingOptions: NonNullable<AgentModelDefinition["thinkingOptions"]>;
  archiveOnFinish: boolean;
  isolation: "local" | "worktree";
  effectiveIsolation: "local" | "worktree";
  submitArchiveOnFinish: boolean | undefined;
  submitIsolation: "local" | "worktree" | undefined;
  canUseWorktreeIsolation: boolean;
  providerResolutionByServerId: Record<string, ProviderResolutionStatus>;
  providerSnapshotRequest: ScheduleProviderSnapshotRequest | null;
  disclosure: ScheduleDisclosureState;
  canSubmit: boolean;
  submitError: string | null;
}

export interface ScheduleFormModel {
  getState: () => ScheduleFormState;
  subscribe: (listener: () => void) => () => void;
  close: () => void;
  applyHosts: (hosts: readonly ScheduleFormHost[]) => void;
  applyAgents: (agents: readonly ScheduleFormAgentOption[]) => void;
  applyProjectTargets: (targets: readonly ScheduleProjectTarget[]) => void;
  applyPreferences: (preferences: FormPreferences | undefined) => void;
  applyProviderSnapshot: (serverId: string, snapshot: ScheduleFormProviderSnapshot) => void;
  setHost: (serverId: string | null) => void;
  /** Create only: run a new agent each time, or send the prompt to an existing agent. */
  setAgentTarget: (target: ScheduleAgentTargetChoice) => void;
  setProject: (optionId: string, display: ScheduleFormDisplay) => void;
  setWorkspace: (workspaceId: string) => void;
  setModel: (provider: AgentProvider, modelId: string) => void;
  applyAgentProfile: (profile: MaterializedAgentProfile) => void;
  setThinking: (thinkingOptionId: string) => void;
  setSessionMode: (modeId: string) => void;
  setName: (value: string) => void;
  setPrompt: (value: string) => void;
  setMaxRuns: (value: string) => void;
  setContextFrom: (value: string) => void;
  setCadence: (value: ScheduleCadence) => void;
  setRunOn: (value: ScheduleRunOn) => void;
  setIsolation: (value: "local" | "worktree") => void;
  setArchiveOnFinish: (value: boolean) => void;
  setSubmitError: (value: string | null) => void;
}

const DEFAULT_CADENCE: ScheduleCadence = { type: "every", everyMs: 60 * 60 * 1000 };
const DEFAULT_TIMEZONE = "UTC";

type ThinkingOption = NonNullable<AgentModelDefinition["thinkingOptions"]>[number];

function newAgentConfig(schedule: ScheduleFormSnapshot["schedule"]) {
  if (schedule?.target.type === "new-agent") {
    return schedule.target.config;
  }
  return null;
}

function buildProjectOptionTestId(optionId: string): string {
  const targetKey = optionId.slice(PROJECT_OPTION_PREFIX.length).replace(/^[^:]+:/, "");
  return `schedule-project-option-${targetKey}`;
}

function buildProjectDisplay(target: ScheduleProjectTarget): ScheduleFormDisplay {
  return { label: target.projectName };
}

function buildStoredProjectDisplay(cwd: string): ScheduleFormDisplay | null {
  const storedPath = cwd.trim();
  if (!storedPath) {
    return null;
  }
  return { label: shortenPath(storedPath) };
}

/**
 * Existing-agent choices stay on the selected host: an agent run is one host's
 * process, so switching hosts drops the choice rather than silently retargeting.
 */
function buildAgentOptions(
  agents: readonly ScheduleFormAgentOption[],
  serverId: string | null,
): ScheduleFormAgentOption[] {
  if (!serverId) {
    return [];
  }
  return agents.filter((agent) => agent.serverId === serverId);
}

function buildProjectOptions(
  targets: readonly ScheduleProjectTarget[],
  serverId: string | null,
): ScheduleFormProjectOption[] {
  if (!serverId) {
    return [];
  }
  return targets
    .filter((target) => target.serverId === serverId)
    .map((target) => ({
      id: target.optionId,
      value: target.optionId,
      label: target.projectName,
      testID: buildProjectOptionTestId(target.optionId),
    }));
}

function resolveProjectTarget(input: {
  targets: readonly ScheduleProjectTarget[];
  serverId: string | null;
  cwd: string;
}): ScheduleProjectTarget | null {
  const cwd = input.cwd.trim();
  if (!input.serverId || !cwd) {
    return null;
  }
  return (
    input.targets.find((target) => target.serverId === input.serverId && target.cwd === cwd) ?? null
  );
}

function findProjectTargetByOptionId(
  targets: readonly ScheduleProjectTarget[],
  optionId: string,
): ScheduleProjectTarget | null {
  return targets.find((target) => target.optionId === optionId) ?? null;
}

function buildWorkspaceOptionTestId(workspaceId: string): string {
  return `schedule-workspace-option-${workspaceId}`;
}

function buildWorkspaceOptions(
  target: ScheduleProjectTarget | null,
): ScheduleFormWorkspaceOption[] {
  if (!target) {
    return [];
  }
  return target.workspaces.map((workspace) => ({
    id: workspace.id,
    value: workspace.id,
    label: workspace.name,
    testID: buildWorkspaceOptionTestId(workspace.id),
    directory: workspace.directory,
  }));
}

function findDefaultWorkspace(target: ScheduleProjectTarget): ScheduleProjectWorkspace | null {
  return (
    target.workspaces.find((workspace) => workspace.directory === target.cwd) ??
    target.workspaces[0] ??
    null
  );
}

function resolveSelectedWorkspaceOption(input: {
  options: readonly ScheduleFormWorkspaceOption[];
  selectedWorkspaceId: string;
  defaultWorkspaceId: string | null;
}): ScheduleFormWorkspaceOption | null {
  const selected = input.selectedWorkspaceId.trim();
  return (
    input.options.find((option) => option.id === selected) ??
    input.options.find((option) => option.id === input.defaultWorkspaceId) ??
    null
  );
}

/**
 * Resolve the project a form state points at, whether cwd is the project root or
 * one of its workspace directories. A stored schedule records only a cwd, so an
 * edit whose run directory is a workspace must still resolve back to its project.
 */
function resolveActiveProjectTarget(input: {
  targets: readonly ScheduleProjectTarget[];
  serverId: string | null;
  cwd: string;
}): { target: ScheduleProjectTarget; defaultWorkspace: ScheduleProjectWorkspace | null } | null {
  const cwd = input.cwd.trim();
  if (!input.serverId || !cwd) {
    return null;
  }
  const direct = resolveProjectTarget(input);
  if (direct) {
    return { target: direct, defaultWorkspace: findDefaultWorkspace(direct) };
  }
  for (const target of input.targets) {
    if (target.serverId !== input.serverId) {
      continue;
    }
    const workspace = target.workspaces.find((entry) => entry.directory === cwd);
    if (workspace) {
      return { target, defaultWorkspace: workspace };
    }
  }
  return null;
}

function resolveProjectDisplay(input: {
  targets: readonly ScheduleProjectTarget[];
  serverId: string | null;
  cwd: string;
}): ScheduleFormDisplay | null {
  const active = resolveActiveProjectTarget(input);
  if (active) {
    return buildProjectDisplay(active.target);
  }
  return buildStoredProjectDisplay(input.cwd);
}

function buildProviderModelsByProvider(entries: ProviderSnapshotEntry[]): ProviderModelsByProvider {
  const map: ProviderModelsByProvider = new Map();
  for (const entry of entries) {
    map.set(entry.provider, filterSelectableModels(entry.models ?? null));
  }
  return map;
}

function resolveSelectedEntry(
  entries: readonly ProviderSnapshotEntry[],
  provider: AgentProvider | null,
): ProviderSnapshotEntry | null {
  if (!provider) {
    return null;
  }
  return entries.find((entry) => entry.provider === provider) ?? null;
}

function resolveModeOptions(
  entries: readonly ProviderSnapshotEntry[],
  provider: AgentProvider | null,
): AgentMode[] {
  return resolveSelectedEntry(entries, provider)?.modes ?? [];
}

function resolveAvailableModels(
  entries: readonly ProviderSnapshotEntry[],
  provider: AgentProvider | null,
): AgentModelDefinition[] | null {
  return filterSelectableModels(resolveSelectedEntry(entries, provider)?.models ?? null);
}

function resolveEffectiveModel(
  models: AgentModelDefinition[] | null,
  modelId: string,
): AgentModelDefinition | null {
  const selectedModelId = modelId.trim();
  if (!models || !selectedModelId) {
    return null;
  }
  return (
    models.find((model) => model.id === selectedModelId) ??
    models.find((model) => model.isDefault) ??
    models[0] ??
    null
  );
}

function resolveThinkingOptions(
  entries: readonly ProviderSnapshotEntry[],
  provider: AgentProvider | null,
  modelId: string,
): NonNullable<AgentModelDefinition["thinkingOptions"]> {
  const model = resolveEffectiveModel(resolveAvailableModels(entries, provider), modelId);
  const options = model?.thinkingOptions ?? [];
  // COMPAT(claudeUltracodePreference): added in v0.17.0, remove after 2027-05-18
  // once schedules edit the Ultracode option independently.
  // Schedules still use a single effort field.
  return findThinkingOptionReplacement(options, "ultracode") &&
    !options.some((option) => option.id === "ultracode")
    ? [...options, { id: "ultracode", label: "Ultra Code" }]
    : options;
}

function resolveModelDisplay(input: {
  entries: readonly ProviderSnapshotEntry[];
  provider: AgentProvider | null;
  modelId: string;
}): ScheduleFormDisplay | null {
  const modelId = input.modelId.trim();
  if (!modelId) {
    return null;
  }
  const model = resolveEffectiveModel(
    resolveAvailableModels(input.entries, input.provider),
    modelId,
  );
  return { label: model?.label ?? modelId };
}

function resolveModeDisplay(input: {
  modeOptions: readonly AgentMode[];
  modeId: string;
}): ScheduleFormDisplay {
  const modeId = input.modeId.trim();
  if (!modeId) {
    return { label: "Default mode" };
  }
  return { label: input.modeOptions.find((mode) => mode.id === modeId)?.label ?? modeId };
}

function resolveThinkingDisplay(input: {
  options: readonly ThinkingOption[];
  thinkingOptionId: string;
}): ScheduleFormDisplay | null {
  const thinkingOptionId = input.thinkingOptionId.trim();
  if (!thinkingOptionId) {
    return null;
  }
  const option = input.options.find((entry) => entry.id === thinkingOptionId) ?? {
    id: thinkingOptionId,
  };
  return { label: formatThinkingOptionLabel(option) };
}

function isSelectedModelValidForProviders(input: {
  providers: readonly ProviderSelectorProvider[];
  selectedProvider: AgentProvider | null;
  selectedModel: string;
}): boolean {
  if (!input.selectedProvider) {
    return false;
  }
  const provider = input.providers.find((entry) => entry.id === input.selectedProvider);
  if (!provider || provider.modelSelection.kind !== "models") {
    return false;
  }
  const selectedModel = input.selectedModel.trim();
  if (!selectedModel) {
    return true;
  }
  return provider.modelSelection.rows.some((row) => row.modelId === selectedModel);
}

function normalizeInitialValues(input: {
  snapshot: ScheduleFormSnapshot;
}): FormInitialValues | undefined {
  const config = newAgentConfig(input.snapshot.schedule);
  if (!config) {
    return undefined;
  }
  return {
    provider: config.provider,
    model: config.model ?? null,
    modeId: config.modeId ?? null,
    thinkingOptionId: config.thinkingOptionId ?? null,
  };
}

function resolveInitialServerId(snapshot: ScheduleFormSnapshot): string | null {
  if (snapshot.mode === "edit") {
    return snapshot.schedule?.serverId ?? snapshot.defaults.serverId ?? null;
  }
  if (snapshot.defaults.initialAgentTarget) return snapshot.defaults.initialAgentTarget.serverId;
  if (snapshot.defaults.serverId !== undefined) {
    return snapshot.defaults.serverId;
  }
  if (snapshot.hosts.length === 1) {
    return snapshot.hosts[0]?.serverId ?? null;
  }
  return null;
}

function makeProviderResolutionRecord(
  serverId: string | null,
): Record<string, ProviderResolutionStatus> {
  if (!serverId) {
    return {};
  }
  return { [serverId]: "pending" };
}

function resolveTargetKind(snapshot: ScheduleFormSnapshot): ScheduleFormTargetKind {
  if (snapshot.mode === "edit" && snapshot.schedule?.target.type === "agent") {
    return "agent";
  }
  if (snapshot.mode === "create" && snapshot.defaults.initialAgentTarget) return "agent";
  return "new-agent";
}

function buildProviderSnapshotRequest(input: {
  targetKind: ScheduleFormTargetKind;
  selectedServerId: string | null;
  workingDir: string;
}): ScheduleProviderSnapshotRequest | null {
  if (input.targetKind !== "new-agent" || !input.selectedServerId || !input.workingDir.trim()) {
    return null;
  }
  return { serverId: input.selectedServerId, cwd: input.workingDir };
}

function buildInitialProjectDisplay(input: {
  config: ReturnType<typeof newAgentConfig>;
  targets: readonly ScheduleProjectTarget[];
  selectedServerId: string | null;
}): ScheduleFormDisplay | null {
  if (!input.config) {
    return null;
  }
  return resolveProjectDisplay({
    targets: input.targets,
    serverId: input.selectedServerId,
    cwd: input.config.cwd,
  });
}

function buildInitialModelDisplay(modelId: string): ScheduleFormDisplay | null {
  if (!modelId) {
    return null;
  }
  return { label: modelId };
}

function buildInitialModeDisplay(modeId: string): ScheduleFormDisplay {
  if (!modeId) {
    return { label: "Default mode" };
  }
  return { label: modeId };
}

function buildInitialThinkingDisplay(thinkingOptionId: string): ScheduleFormDisplay | null {
  if (!thinkingOptionId) {
    return null;
  }
  return { label: formatThinkingOptionLabel({ id: thinkingOptionId }) };
}

function formatInitialMaxRuns(schedule: ScheduleFormSnapshot["schedule"]): string {
  if (schedule?.maxRuns == null) {
    return "";
  }
  return String(schedule.maxRuns);
}

function resolveInitialSubmitCadence(
  schedule: ScheduleFormSnapshot["schedule"],
  initialCadence: NormalizedScheduleCadence,
): CronCadence | undefined {
  return schedule || initialCadence.type === "at" || initialCadence.type === "atReset"
    ? undefined
    : initialCadence;
}

function resolveInitialIsolation(input: {
  config: ReturnType<typeof newAgentConfig>;
  preferences: FormPreferences | undefined;
}): "local" | "worktree" {
  if (input.config) {
    return input.config.isolation ?? "local";
  }
  return input.preferences?.isolation ?? "local";
}

function resolveSelectedProjectOptionId(target: ScheduleProjectTarget | null): string {
  return target?.optionId ?? "";
}

function buildInitialProviderResolution(
  request: ScheduleProviderSnapshotRequest | null,
): Record<string, ProviderResolutionStatus> {
  if (!request) {
    return {};
  }
  return makeProviderResolutionRecord(request.serverId);
}

function resolveCanUseWorktreeIsolation(input: {
  state: Pick<ScheduleFormState, "selectedServerId" | "workingDir">;
  hosts: readonly ScheduleFormHost[];
  targets: readonly ScheduleProjectTarget[];
}): boolean {
  const active = resolveActiveProjectTarget({
    targets: input.targets,
    serverId: input.state.selectedServerId,
    cwd: input.state.workingDir,
  });
  const host = input.hosts.find((entry) => entry.serverId === input.state.selectedServerId);
  return Boolean(active?.target.isGit && host?.supportsWorkspaceMultiplicity);
}

function selectedHostSupportsWorkspaceMultiplicity(input: {
  hosts: readonly ScheduleFormHost[];
  selectedServerId: string | null;
}): boolean {
  return (
    input.hosts.find((entry) => entry.serverId === input.selectedServerId)
      ?.supportsWorkspaceMultiplicity === true
  );
}

function resolveEffectiveIsolation(input: {
  isolation: "local" | "worktree";
  canUseWorktreeIsolation: boolean;
  selectedServerId: string | null;
  providerResolutionByServerId: Record<string, ProviderResolutionStatus>;
}): "local" | "worktree" {
  if (input.isolation !== "worktree") {
    return "local";
  }
  if (input.canUseWorktreeIsolation) {
    return "worktree";
  }
  if (
    !input.selectedServerId ||
    input.providerResolutionByServerId[input.selectedServerId] !== "complete"
  ) {
    return "worktree";
  }
  return "local";
}

function resolveDisclosure(state: ScheduleFormState): ScheduleDisclosureState {
  // The target choice is create-only: an existing schedule keeps the target it was
  // created with, and the update RPC cannot retarget it anyway.
  const showAgentTargetField = state.mode === "create";
  if (state.targetKind === "agent") {
    return {
      showProjectField: false,
      showWorkspaceField: false,
      showModelField: false,
      showThinkingField: false,
      showModeField: false,
      showIsolationField: false,
      showArchiveOnFinishField: false,
      showAgentTargetField,
    };
  }

  const hasProject = state.workingDir.trim().length > 0;
  const hasSelectedProvider = Boolean(state.selectedProvider);
  const hasSelectedModel = Boolean(state.selectedProvider && state.selectedModel.trim());
  const showProjectField = state.mode === "edit" || Boolean(state.selectedServerId);
  // Keep the model choice visible independently of the project/workspace choice.
  // The renderer waits for a project before enabling its project-scoped catalog.
  const showModelField = Boolean(state.selectedServerId);
  return {
    showProjectField,
    // A single workspace is the project root; there is nothing to choose.
    showWorkspaceField: hasProject && state.workspaceOptions.length > 1,
    showModelField,
    showThinkingField:
      showModelField && hasSelectedModel && state.availableThinkingOptions.length > 0,
    showModeField:
      showModelField && (!hasProject || !hasSelectedProvider || state.modeOptions.length > 0),
    showIsolationField: hasProject && state.canUseWorktreeIsolation,
    showArchiveOnFinishField:
      hasProject &&
      selectedHostSupportsWorkspaceMultiplicity({
        hosts: state.hosts,
        selectedServerId: state.selectedServerId,
      }),
    showAgentTargetField,
  };
}

/** First actionable blocker; does not mutate or reconstruct the form's drafts. */
export function scheduleFormBlocker(state: ScheduleFormState): string | null {
  if (!state.selectedServerId) return "chooseHost";
  if (
    state.targetKind !== "agent" &&
    state.mode === "create" &&
    !state.selectedProjectOptionId.trim()
  )
    return "chooseProject";
  if (state.targetKind === "agent" && state.mode === "create" && !state.selectedAgentId.trim())
    return "chooseAgent";
  if (
    !state.prompt.trim() &&
    (!(state.targetKind === "agent" && state.mode === "edit") || state.promptChanged)
  )
    return "describeTask";
  if (state.targetKind !== "agent" && !state.submitCwd.trim()) return "chooseWorkspace";
  if (
    state.targetKind !== "agent" &&
    !isSelectedModelValidForProviders({
      providers: state.modelSelectorProviders,
      selectedProvider: state.selectedProvider,
      selectedModel: state.selectedModel,
    })
  )
    return "chooseModel";
  if (!state.canSubmit)
    return state.targetKind === "agent" && state.mode === "edit" ? "makeChanges" : "checkCadence";
  return null;
}

function resolveCanSubmit(state: ScheduleFormState): boolean {
  if (state.targetKind === "agent") {
    // Heartbeats retain their target and provider settings.
    if (state.mode === "edit") {
      if (state.promptChanged && state.prompt.trim().length === 0) return false;
      return state.submitCadence !== undefined || state.promptChanged || state.nameChanged;
    }
    return (
      state.submitCadence !== undefined &&
      state.prompt.trim().length > 0 &&
      state.selectedAgentId.trim().length > 0
    );
  }
  if (state.prompt.trim().length === 0) {
    return false;
  }
  const hasSubmitCwd = state.submitCwd.trim().length > 0;
  const hasMatchedProject = state.selectedProjectOptionId.trim().length > 0;
  if (state.mode === "create" && !hasMatchedProject) {
    return false;
  }
  if (!hasSubmitCwd) {
    return false;
  }
  return isSelectedModelValidForProviders({
    providers: state.modelSelectorProviders,
    selectedProvider: state.selectedProvider,
    selectedModel: state.selectedModel,
  });
}

function updateDerivedState(input: {
  state: ScheduleFormState;
  hosts: readonly ScheduleFormHost[];
  agents: readonly ScheduleFormAgentOption[];
  targets: readonly ScheduleProjectTarget[];
  providerEntries: readonly ProviderSnapshotEntry[];
}): ScheduleFormState {
  const modeOptions = resolveModeOptions(input.providerEntries, input.state.selectedProvider);
  const availableThinkingOptions = resolveThinkingOptions(
    input.providerEntries,
    input.state.selectedProvider,
    input.state.selectedModel,
  );
  const canUseWorktreeIsolation = resolveCanUseWorktreeIsolation({
    state: input.state,
    hosts: input.hosts,
    targets: input.targets,
  });
  const canSubmitWorkspaceLifecycleOptions = selectedHostSupportsWorkspaceMultiplicity({
    hosts: input.hosts,
    selectedServerId: input.state.selectedServerId,
  });
  const effectiveIsolation = resolveEffectiveIsolation({
    isolation: input.state.isolation,
    canUseWorktreeIsolation,
    selectedServerId: input.state.selectedServerId,
    providerResolutionByServerId: input.state.providerResolutionByServerId,
  });
  const active = resolveActiveProjectTarget({
    targets: input.targets,
    serverId: input.state.selectedServerId,
    cwd: input.state.workingDir,
  });
  const workspaceOptions = buildWorkspaceOptions(active?.target ?? null);
  const selectedWorkspace = resolveSelectedWorkspaceOption({
    options: workspaceOptions,
    selectedWorkspaceId: input.state.selectedWorkspaceId,
    defaultWorkspaceId: active?.defaultWorkspace?.id ?? null,
  });
  const fallbackCwd = active?.target.cwd ?? input.state.workingDir;
  const agentOptions = buildAgentOptions(input.agents, input.state.selectedServerId);
  const nextState: ScheduleFormState = {
    ...input.state,
    hosts: [...input.hosts],
    agentOptions,
    // A selected agent that left the directory (or moved hosts) cannot run anything.
    selectedAgentId: agentOptions.some((agent) => agent.id === input.state.selectedAgentId)
      ? input.state.selectedAgentId
      : "",
    projectOptions: buildProjectOptions(input.targets, input.state.selectedServerId),
    projectDisplay: resolveProjectDisplay({
      targets: input.targets,
      serverId: input.state.selectedServerId,
      cwd: input.state.workingDir,
    }),
    selectedProjectOptionId: active?.target.optionId ?? input.state.selectedProjectOptionId,
    workspaceOptions,
    selectedWorkspaceId: selectedWorkspace?.id ?? "",
    selectedWorkspaceDisplay: selectedWorkspace ? { label: selectedWorkspace.label } : null,
    submitCwd: (selectedWorkspace?.directory ?? fallbackCwd).trim(),
    selectedModelDisplay: resolveModelDisplay({
      entries: input.providerEntries,
      provider: input.state.selectedProvider,
      modelId: input.state.selectedModel,
    }),
    selectedModeDisplay: resolveModeDisplay({ modeOptions, modeId: input.state.selectedMode }),
    selectedThinkingDisplay: resolveThinkingDisplay({
      options: availableThinkingOptions,
      thinkingOptionId: input.state.selectedThinkingOptionId,
    }),
    modeOptions,
    availableThinkingOptions,
    canUseWorktreeIsolation,
    effectiveIsolation,
    submitArchiveOnFinish: canSubmitWorkspaceLifecycleOptions
      ? input.state.archiveOnFinish
      : undefined,
    submitIsolation: canSubmitWorkspaceLifecycleOptions ? effectiveIsolation : undefined,
  };
  const disclosure = resolveDisclosure(nextState);
  return { ...nextState, disclosure, canSubmit: resolveCanSubmit({ ...nextState, disclosure }) };
}

function initialTaskSettings(schedule: ScheduleFormSnapshot["schedule"]) {
  const parsed = parseTaskModePrompt(schedule?.prompt ?? "");
  return {
    prompt: parsed.text,
    promptChanged: false,
    nameChanged: false,
  };
}

function buildInitialWorkspaceState(
  snapshot: ScheduleFormSnapshot,
  selectedServerId: string | null,
  workingDir: string,
): Pick<
  ScheduleFormState,
  | "selectedProjectOptionId"
  | "workspaceOptions"
  | "selectedWorkspaceId"
  | "selectedWorkspaceDisplay"
  | "submitCwd"
> {
  const initialActive = resolveActiveProjectTarget({
    targets: snapshot.defaults.projectTargets,
    serverId: selectedServerId,
    cwd: workingDir,
  });
  const initialWorkspaceOptions = buildWorkspaceOptions(initialActive?.target ?? null);
  const initialWorkspace = resolveSelectedWorkspaceOption({
    options: initialWorkspaceOptions,
    selectedWorkspaceId: "",
    defaultWorkspaceId: initialActive?.defaultWorkspace?.id ?? null,
  });
  return {
    selectedProjectOptionId: resolveSelectedProjectOptionId(initialActive?.target ?? null),
    workspaceOptions: initialWorkspaceOptions,
    selectedWorkspaceId: initialWorkspace?.id ?? "",
    selectedWorkspaceDisplay: initialWorkspace ? { label: initialWorkspace.label } : null,
    submitCwd: (initialWorkspace?.directory ?? initialActive?.target.cwd ?? workingDir).trim(),
  };
}

function buildInitialAgentState(
  config: ReturnType<typeof newAgentConfig>,
): Pick<
  ScheduleFormState,
  | "selectedProvider"
  | "selectedModel"
  | "selectedMode"
  | "selectedThinkingOptionId"
  | "selectedModelDisplay"
  | "selectedModeDisplay"
  | "selectedThinkingDisplay"
  | "archiveOnFinish"
> {
  const initialModel = config?.model ?? "";
  const initialMode = config?.modeId ?? "";
  const initialThinking = config?.thinkingOptionId ?? "";
  return {
    selectedProvider: config?.provider ?? null,
    selectedModel: initialModel,
    selectedMode: initialMode,
    selectedThinkingOptionId: initialThinking,
    selectedModelDisplay: buildInitialModelDisplay(initialModel),
    selectedModeDisplay: buildInitialModeDisplay(initialMode),
    selectedThinkingDisplay: buildInitialThinkingDisplay(initialThinking),
    archiveOnFinish: config?.archiveOnFinish ?? true,
  };
}

function initialContextFrom(schedule: ScheduleFormSnapshot["schedule"]) {
  return { contextFrom: schedule?.contextFrom ?? "" };
}

function buildInitialState(snapshot: ScheduleFormSnapshot): ScheduleFormState {
  const draft = snapshot.mode === "create" ? snapshot.defaults.initialDraft : undefined;
  const selectedServerId = resolveInitialServerId(snapshot);
  const config = newAgentConfig(snapshot.schedule);
  const targetKind = resolveTargetKind(snapshot);
  const workingDir = config?.cwd ?? "";
  const workspaceState = buildInitialWorkspaceState(snapshot, selectedServerId, workingDir);
  const providerSnapshotRequest = buildProviderSnapshotRequest({
    targetKind,
    selectedServerId,
    workingDir,
  });
  const initialCadence = normalizeScheduleFormCadence(
    snapshot.schedule?.cadence ?? draft?.cadence ?? DEFAULT_CADENCE,
    snapshot.defaults.timezone ?? DEFAULT_TIMEZONE,
  );
  const state: ScheduleFormState = {
    mode: snapshot.mode,
    targetKind,
    name: snapshot.schedule?.name ?? draft?.name ?? "",
    ...initialTaskSettings(snapshot.schedule),
    ...(draft ? { prompt: draft.prompt } : {}),
    ...(snapshot.mode === "create" && snapshot.defaults.initialAgentTarget?.prompt !== undefined
      ? { prompt: snapshot.defaults.initialAgentTarget.prompt }
      : {}),
    maxRuns: formatInitialMaxRuns(snapshot.schedule),
    ...initialContextFrom(snapshot.schedule),
    cadence: initialCadence,
    submitCadence: resolveInitialSubmitCadence(snapshot.schedule, initialCadence),
    runOn: snapshot.schedule?.runOn ?? { type: "local" },
    hosts: [...snapshot.hosts],
    agentOptions: [],
    projectOptions: buildProjectOptions(snapshot.defaults.projectTargets, selectedServerId),
    selectedServerId,
    selectedAgentId: "",
    ...buildInitialAgentState(config),
    workingDir,
    projectDisplay: buildInitialProjectDisplay({
      config,
      targets: snapshot.defaults.projectTargets,
      selectedServerId,
    }),
    ...workspaceState,
    modelSelectorProviders: [],
    modeOptions: [],
    availableThinkingOptions: [],
    isolation: resolveInitialIsolation({ config, preferences: snapshot.defaults.preferences }),
    effectiveIsolation: "local",
    submitArchiveOnFinish: undefined,
    submitIsolation: undefined,
    canUseWorktreeIsolation: false,
    providerResolutionByServerId: buildInitialProviderResolution(providerSnapshotRequest),
    providerSnapshotRequest,
    disclosure: {
      showProjectField: false,
      showWorkspaceField: false,
      showModelField: false,
      showThinkingField: false,
      showModeField: false,
      showIsolationField: false,
      showArchiveOnFinishField: false,
      showAgentTargetField: false,
    },
    canSubmit: false,
    submitError: null,
  };
  return updateDerivedState({
    state,
    hosts: snapshot.hosts,
    agents: [],
    targets: snapshot.defaults.projectTargets,
    providerEntries: [],
  });
}

function toFormState(state: ScheduleFormState): FormState {
  return {
    provider: state.selectedProvider,
    modeId: state.selectedMode,
    model: state.selectedModel,
    thinkingOptionId: state.selectedThinkingOptionId,
    systemPrompt: "",
  };
}

function applyResolvedFormState(state: ScheduleFormState, form: FormState): ScheduleFormState {
  return {
    ...state,
    selectedProvider: form.provider,
    selectedMode: form.modeId,
    selectedModel: form.model,
    selectedThinkingOptionId: form.thinkingOptionId,
  };
}

function resolveSnapshotSelection(input: {
  state: ScheduleFormState;
  snapshot: ScheduleFormSnapshot;
  initialValues: FormInitialValues | undefined;
  preferences: FormPreferences | null;
  providerEntries: ProviderSnapshotEntry[];
  userModified: UserModifiedFields;
}): ScheduleFormState {
  const providerDefinitions = buildProviderDefinitions(input.providerEntries);
  const allowedProviderMap = buildProviderDefinitionMapForStatuses({
    snapshotEntries: input.providerEntries,
    providerDefinitions,
    statuses: RESOLVABLE_PROVIDER_STATUSES,
  });
  const resolved = resolveFormStateFromProviderModels(
    input.initialValues,
    input.preferences,
    buildProviderModelsByProvider(input.providerEntries),
    input.userModified,
    toFormState(input.state),
    allowedProviderMap,
  );
  return applyResolvedFormState(input.state, resolved);
}

function preferencesForSnapshotResolution(
  snapshot: ScheduleFormSnapshot,
  preferences: FormPreferences | null,
): FormPreferences | null {
  return snapshot.mode === "edit" ? null : preferences;
}

function pickModeForProvider(input: {
  entries: readonly ProviderSnapshotEntry[];
  provider: AgentProvider;
  currentProvider: AgentProvider | null;
  currentMode: string;
}): string {
  const currentMode = input.currentMode.trim();
  if (input.currentProvider === input.provider && currentMode) {
    return currentMode;
  }
  const entry = resolveSelectedEntry(input.entries, input.provider);
  return entry?.defaultModeId ?? entry?.modes?.[0]?.id ?? "";
}

function pickModelForProvider(input: {
  entries: readonly ProviderSnapshotEntry[];
  provider: AgentProvider;
  modelId: string;
}): string {
  const normalizedModelId = input.modelId.trim();
  if (normalizedModelId) {
    return normalizedModelId;
  }
  return resolveDefaultModelId(resolveAvailableModels(input.entries, input.provider));
}

function thinkingDraftKey(provider: AgentProvider, modelId: string): string {
  return `${provider}:${modelId}`;
}

function seedThinkingDrafts(
  drafts: Map<string, string>,
  preferences: FormPreferences | null,
): void {
  for (const [provider, providerPreferences] of Object.entries(
    preferences?.providerPreferences ?? {},
  )) {
    for (const [modelId, thinkingOptionId] of Object.entries(
      providerPreferences?.thinkingByModel ?? {},
    )) {
      const key = thinkingDraftKey(provider as AgentProvider, modelId);
      if (!drafts.has(key)) {
        drafts.set(key, thinkingOptionId);
      }
    }
  }
}

function canonicalizeThinkingDrafts(
  drafts: Map<string, string>,
  entries: readonly ProviderSnapshotEntry[],
): void {
  for (const entry of entries) {
    const models = filterSelectableModels(entry.models ?? null);
    if (!models) {
      continue;
    }
    for (const model of models) {
      const canonicalKey = thinkingDraftKey(entry.provider, model.id);
      if (drafts.has(canonicalKey)) {
        continue;
      }
      const resolvedAlias = model.aliases?.find(
        (alias) =>
          findModelByReference(models, alias)?.id === model.id &&
          drafts.has(thinkingDraftKey(entry.provider, alias)),
      );
      if (!resolvedAlias) {
        continue;
      }
      const aliasedThinking = drafts.get(thinkingDraftKey(entry.provider, resolvedAlias));
      if (aliasedThinking !== undefined) {
        drafts.set(canonicalKey, aliasedThinking);
      }
    }
  }
}

export function openScheduleForm(snapshot: ScheduleFormSnapshot): ScheduleFormModel {
  const listeners = new Set<() => void>();
  const initialValues = normalizeInitialValues({
    snapshot,
  });
  let closed = false;
  let hosts = snapshot.hosts;
  let agents: readonly ScheduleFormAgentOption[] = [];
  let pendingInitialTarget =
    snapshot.mode === "create" ? snapshot.defaults.initialAgentTarget : undefined;
  let projectTargets = snapshot.defaults.projectTargets;
  let preferences = snapshot.defaults.preferences ?? null;
  const thinkingDrafts = new Map<string, string>();
  seedThinkingDrafts(thinkingDrafts, preferences);
  const initialAgentConfig = newAgentConfig(snapshot.schedule);
  if (
    initialAgentConfig?.provider &&
    initialAgentConfig.model &&
    initialAgentConfig.thinkingOptionId
  ) {
    thinkingDrafts.set(
      thinkingDraftKey(initialAgentConfig.provider, initialAgentConfig.model),
      initialAgentConfig.thinkingOptionId,
    );
  }
  let providerEntries: ProviderSnapshotEntry[] = [];
  let userModified = { ...INITIAL_USER_MODIFIED, isolation: false };
  const timezone = snapshot.defaults.timezone ?? DEFAULT_TIMEZONE;
  let state = buildInitialState(snapshot);

  function publish(nextState: ScheduleFormState): void {
    if (closed) {
      return;
    }
    state = updateDerivedState({
      state: nextState,
      hosts,
      agents,
      targets: projectTargets,
      providerEntries,
    });
    for (const listener of listeners) {
      listener();
    }
  }

  function requestProviderSnapshot(serverId: string | null, cwd: string): void {
    const trimmedCwd = cwd.trim();
    if (!serverId || !trimmedCwd) {
      publish({
        ...state,
        providerSnapshotRequest: null,
      });
      return;
    }
    publish({
      ...state,
      providerResolutionByServerId: {
        ...state.providerResolutionByServerId,
        [serverId]: "pending",
      },
      providerSnapshotRequest: { serverId, cwd: trimmedCwd },
    });
  }

  function clearProviderSelection(nextState: ScheduleFormState): ScheduleFormState {
    providerEntries = [];
    return {
      ...nextState,
      selectedProvider: null,
      selectedModel: "",
      selectedMode: "",
      selectedThinkingOptionId: "",
      modelSelectorProviders: [],
      modeOptions: [],
      availableThinkingOptions: [],
      selectedModelDisplay: null,
      selectedModeDisplay: { label: "Default mode" },
      selectedThinkingDisplay: null,
      providerSnapshotRequest: null,
    };
  }

  function resolvePreferences(nextState: ScheduleFormState): ScheduleFormState {
    let resolved = nextState;
    if (
      snapshot.mode === "create" &&
      !userModified.isolation &&
      preferences?.isolation !== undefined
    ) {
      resolved = { ...resolved, isolation: preferences.isolation };
    }
    if (providerEntries.length === 0 || resolved.targetKind !== "new-agent") {
      return resolved;
    }
    return resolveSnapshotSelection({
      state: resolved,
      snapshot,
      initialValues,
      preferences: preferencesForSnapshotResolution(snapshot, preferences),
      providerEntries,
      userModified,
    });
  }

  return {
    getState: () => state,
    subscribe(listener) {
      if (closed) {
        return () => {};
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close() {
      closed = true;
      listeners.clear();
    },
    applyHosts(nextHosts) {
      if (closed || hosts === nextHosts) {
        return;
      }
      hosts = nextHosts;
      publish(state);
    },
    applyAgents(nextAgents) {
      if (closed || agents === nextAgents) {
        return;
      }
      agents = nextAgents;
      // Directory hydration may be late. Resolve the exact host/workspace identity once,
      // then normal removal and user selections retain their existing ownership.
      const initial = pendingInitialTarget;
      const match =
        initial && state.selectedServerId === initial.serverId
          ? agents.find(
              (agent) =>
                agent.serverId === initial.serverId &&
                agent.id === initial.agentId &&
                agent.workspaceId === initial.workspaceId,
            )
          : undefined;
      if (match) {
        pendingInitialTarget = undefined;
        publish({ ...state, targetKind: "agent", selectedAgentId: match.id });
        return;
      }
      publish(state);
    },
    applyProjectTargets(nextTargets) {
      if (closed || projectTargets === nextTargets) {
        return;
      }
      projectTargets = nextTargets;
      publish(state);
    },
    applyPreferences(nextPreferences) {
      const normalizedPreferences = nextPreferences ?? null;
      if (closed || preferences === normalizedPreferences) {
        return;
      }
      preferences = normalizedPreferences;
      seedThinkingDrafts(thinkingDrafts, preferences);
      publish(resolvePreferences(state));
    },
    applyProviderSnapshot(serverId, providerSnapshot) {
      if (closed || state.selectedServerId !== serverId) {
        return;
      }
      providerEntries = providerSnapshot.entries;
      canonicalizeThinkingDrafts(thinkingDrafts, providerEntries);
      const isPendingResolution = state.providerSnapshotRequest?.serverId === serverId;
      const resolved =
        state.targetKind !== "agent"
          ? resolveSnapshotSelection({
              state,
              snapshot,
              initialValues,
              preferences: preferencesForSnapshotResolution(snapshot, preferences),
              providerEntries,
              userModified,
            })
          : state;
      const providerResolutionByServerId: Record<string, ProviderResolutionStatus> = {
        ...state.providerResolutionByServerId,
      };
      if (isPendingResolution) {
        providerResolutionByServerId[serverId] = "complete";
      }
      const hiddenByScope = useModelVisibilityStore.getState().hiddenByScope;
      publish({
        ...resolved,
        modelSelectorProviders: filterHiddenModelRows(
          buildSelectableProviderSelectorProviders(providerEntries, {
            selectedProvider: resolved.selectedProvider,
          }),
          (provider, modelId) => isModelHidden(hiddenByScope, serverId, provider, modelId),
        ),
        providerResolutionByServerId,
        providerSnapshotRequest: isPendingResolution ? null : state.providerSnapshotRequest,
      });
    },
    setHost(serverId) {
      if (closed || state.selectedServerId === serverId) {
        return;
      }
      pendingInitialTarget = undefined;
      publish(
        clearProviderSelection({
          ...state,
          selectedServerId: serverId,
          selectedAgentId: "",
          workingDir: "",
          projectDisplay: null,
          selectedProjectOptionId: "",
          workspaceOptions: [],
          selectedWorkspaceId: "",
          selectedWorkspaceDisplay: null,
          submitCwd: "",
          providerResolutionByServerId: {},
        }),
      );
    },
    setAgentTarget(target) {
      if (closed || state.mode === "edit") {
        return;
      }
      pendingInitialTarget = undefined;
      if (target.kind === "new-agent") {
        if (state.targetKind !== "agent" && state.selectedAgentId.length === 0) {
          return;
        }
        publish({ ...state, targetKind: "new-agent", selectedAgentId: "" });
        return;
      }
      const option = state.agentOptions.find((agent) => agent.id === target.agentId);
      if (!option) {
        return;
      }
      if (state.targetKind === "agent" && state.selectedAgentId === option.id) {
        return;
      }
      publish({
        ...state,
        targetKind: "agent",
        selectedAgentId: option.id,
        selectedServerId: option.serverId,
      });
    },
    setProject(optionId, display) {
      if (closed) {
        return;
      }
      const target = findProjectTargetByOptionId(projectTargets, optionId);
      if (!target) {
        return;
      }
      const providerScopeChanged =
        state.selectedServerId !== target.serverId || state.workingDir !== target.cwd;
      if (!providerScopeChanged && state.selectedProjectOptionId === target.optionId) {
        return;
      }
      const nextState = {
        ...state,
        selectedServerId: target.serverId,
        workingDir: target.cwd,
        projectDisplay: display,
        selectedProjectOptionId: target.optionId,
        // The new project owns its own workspaces; never carry a stale directory.
        selectedWorkspaceId: "",
        selectedWorkspaceDisplay: null,
      };
      publish(providerScopeChanged ? clearProviderSelection(nextState) : nextState);
      if (!providerScopeChanged) {
        return;
      }
      requestProviderSnapshot(target.serverId, target.cwd);
    },
    setWorkspace(workspaceId) {
      if (closed || state.selectedWorkspaceId === workspaceId) {
        return;
      }
      const option = state.workspaceOptions.find((entry) => entry.id === workspaceId);
      if (!option) {
        return;
      }
      publish({
        ...state,
        selectedWorkspaceId: option.id,
        selectedWorkspaceDisplay: { label: option.label },
      });
    },
    setModel(provider, modelId) {
      if (closed) {
        return;
      }
      const selectedModel = pickModelForProvider({ entries: providerEntries, provider, modelId });
      const availableModels = resolveAvailableModels(providerEntries, provider);
      const selectedThinkingOptionId = resolveThinkingOptionId({
        availableModels,
        modelId: selectedModel,
        requestedThinkingOptionId:
          thinkingDrafts.get(thinkingDraftKey(provider, selectedModel)) ?? "",
      });
      if (selectedModel && selectedThinkingOptionId) {
        thinkingDrafts.set(thinkingDraftKey(provider, selectedModel), selectedThinkingOptionId);
      }
      userModified = {
        ...userModified,
        provider: true,
        model: true,
        modeId: true,
        thinkingOptionId: true,
      };
      publish({
        ...state,
        selectedProvider: provider,
        selectedModel,
        selectedMode: pickModeForProvider({
          entries: providerEntries,
          provider,
          currentProvider: state.selectedProvider,
          currentMode: state.selectedMode,
        }),
        selectedThinkingOptionId,
      });
    },
    applyAgentProfile(profile) {
      if (closed) {
        return;
      }
      const provider = profile.provider.trim();
      if (!provider) {
        return;
      }
      const selectedModel = pickModelForProvider({
        entries: providerEntries,
        provider,
        modelId: profile.modelId,
      });
      const availableModels = resolveAvailableModels(providerEntries, provider);
      const selectedThinkingOptionId = resolveThinkingOptionId({
        availableModels,
        modelId: selectedModel,
        requestedThinkingOptionId: profile.thinkingOptionId,
      });
      if (selectedModel && selectedThinkingOptionId) {
        thinkingDrafts.set(thinkingDraftKey(provider, selectedModel), selectedThinkingOptionId);
      }
      // A profile may name a mode the host has not reported yet; keep it rather than
      // silently dropping it, but drop a mode the loaded provider does not offer.
      const entry = resolveSelectedEntry(providerEntries, provider);
      const modeOptions = entry?.modes ?? [];
      const requestedMode = profile.modeId.trim();
      let selectedMode = requestedMode;
      if (modeOptions.length > 0 && !modeOptions.some((mode) => mode.id === requestedMode)) {
        selectedMode = entry?.defaultModeId ?? modeOptions[0]?.id ?? "";
      }
      userModified = {
        ...userModified,
        provider: true,
        model: true,
        modeId: true,
        thinkingOptionId: true,
      };
      publish({
        ...state,
        selectedProvider: provider,
        selectedModel,
        selectedMode,
        selectedThinkingOptionId,
      });
    },
    setThinking(thinkingOptionId) {
      if (closed) {
        return;
      }
      if (state.selectedProvider && state.selectedModel) {
        thinkingDrafts.set(
          thinkingDraftKey(state.selectedProvider, state.selectedModel),
          thinkingOptionId,
        );
      }
      userModified = { ...userModified, thinkingOptionId: true };
      publish({ ...state, selectedThinkingOptionId: thinkingOptionId });
    },
    setSessionMode(modeId) {
      if (closed) {
        return;
      }
      userModified = { ...userModified, modeId: true };
      publish({ ...state, selectedMode: modeId });
    },
    setName(value) {
      const original = snapshot.schedule?.name?.trim() ?? "";
      publish({ ...state, name: value, nameChanged: value.trim() !== original });
    },
    setPrompt(value) {
      const original = parseTaskModePrompt(snapshot.schedule?.prompt ?? "").text;
      publish({ ...state, prompt: value, promptChanged: value.trim() !== original.trim() });
    },
    setMaxRuns(value) {
      publish({ ...state, maxRuns: value });
    },
    setContextFrom(value) {
      publish({ ...state, contextFrom: value });
    },
    setCadence(value) {
      // The recurring editor cannot retime or convert an existing one-shot or reset schedule.
      if (state.cadence.type === "at" || state.cadence.type === "atReset" || value.type === "at")
        return;
      const cadence = normalizeScheduleFormCadence(value, timezone);
      if (cadence.type === "at" || cadence.type === "atReset") return;
      publish({ ...state, cadence, submitCadence: cadence });
    },
    setRunOn(value) {
      if (closed || state.runOn.type === value.type) return;
      publish({ ...state, runOn: value });
    },
    setIsolation(value) {
      userModified = { ...userModified, isolation: true };
      publish({ ...state, isolation: value });
    },
    setArchiveOnFinish(value) {
      publish({ ...state, archiveOnFinish: value });
    },
    setSubmitError(value) {
      publish({ ...state, submitError: value });
    },
  };
}
