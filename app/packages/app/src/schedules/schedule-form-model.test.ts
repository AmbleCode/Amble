// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type {
  AgentMode,
  AgentModelDefinition,
  ProviderSnapshotEntry,
} from "@getpaseo/protocol/agent-types";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import type { FormPreferences } from "@/create-agent-preferences/preferences";
import { describe, expect, it } from "vitest";
import { buildProjects } from "@/utils/projects";
import {
  buildScheduleProjectTargets,
  buildProjectOptionId,
  type ScheduleProjectTarget,
  type ScheduleProjectWorkspace,
} from "./schedule-project-targets";
import {
  scheduleFormBlocker,
  openScheduleForm,
  type ScheduleFormSnapshot,
} from "./schedule-form-model";

type TestSchedule = ScheduleSummary & { serverId: string; serverName: string };

const HOSTS = [
  { serverId: "host-a", label: "Host A", supportsWorkspaceMultiplicity: true },
  { serverId: "host-b", label: "Host B", supportsWorkspaceMultiplicity: true },
] as const;

const MOCK_MODES: AgentMode[] = [{ id: "load-test", label: "Load test" }];

const HOST_A_MODELS: AgentModelDefinition[] = [
  {
    provider: "mock",
    id: "model-a",
    label: "Model A",
    isDefault: true,
  },
];

const HOST_B_MODELS: AgentModelDefinition[] = [
  {
    provider: "mock",
    id: "model-b",
    label: "Model B",
    aliases: ["model-b-legacy"],
    isDefault: true,
    defaultThinkingOptionId: "high",
    thinkingOptions: [
      { id: "low", label: "Low" },
      { id: "high", label: "High", isDefault: true },
    ],
  },
];

const THINKING_MODELS: AgentModelDefinition[] = [
  HOST_B_MODELS[0]!,
  {
    provider: "mock",
    id: "model-c",
    label: "Model C",
    defaultThinkingOptionId: "low",
    thinkingOptions: [
      { id: "low", label: "Low", isDefault: true },
      { id: "high", label: "High" },
    ],
  },
];

const ALL_MODELS = [...HOST_A_MODELS, ...HOST_B_MODELS];

function target(input: {
  serverId: string;
  projectKey: string;
  projectName: string;
  cwd: string;
  isGit?: boolean;
  workspaces?: ScheduleProjectWorkspace[];
}): ScheduleProjectTarget {
  return {
    optionId: buildProjectOptionId(input.serverId, input.projectKey),
    serverId: input.serverId,
    serverName: input.serverId === "host-a" ? "Host A" : "Host B",
    projectViewKey: input.projectKey,
    projectName: input.projectName,
    cwd: input.cwd,
    isGit: input.isGit ?? true,
    workspaces: input.workspaces ?? [],
  };
}

function workspace(input: {
  id: string;
  name: string;
  directory: string;
  workspaceKind?: ScheduleProjectWorkspace["workspaceKind"];
  currentBranch?: string | null;
}): ScheduleProjectWorkspace {
  return {
    id: input.id,
    name: input.name,
    directory: input.directory,
    workspaceKind: input.workspaceKind ?? "worktree",
    currentBranch: input.currentBranch ?? null,
  };
}

const PROJECT_TARGETS = [
  target({
    serverId: "host-a",
    projectKey: "project-a",
    projectName: "Project A",
    cwd: "/repo/a",
  }),
  target({
    serverId: "host-b",
    projectKey: "project-b",
    projectName: "Project B",
    cwd: "/repo/b",
  }),
];

function scheduleOnHost(input: {
  serverId: string;
  serverName: string;
  cwd: string;
  model: string;
  provider?: string;
  thinkingOptionId?: string | null;
  cadence?: ScheduleSummary["cadence"];
}): TestSchedule {
  return {
    id: `schedule-${input.serverId}`,
    serverId: input.serverId,
    serverName: input.serverName,
    name: "Nightly",
    prompt: "Run the schedule",
    cadence: input.cadence ?? { type: "cron", expression: "0 9 * * *" },
    target: {
      type: "new-agent",
      config: {
        provider: input.provider ?? "mock",
        cwd: input.cwd,
        model: input.model,
        modeId: "load-test",
        thinkingOptionId:
          input.thinkingOptionId === undefined ? "high" : (input.thinkingOptionId ?? undefined),
        archiveOnFinish: false,
        isolation: "worktree",
      },
    },
    status: "active",
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-01T00:00:00.000Z",
    nextRunAt: "2026-07-02T00:00:00.000Z",
    lastRunAt: null,
    pausedAt: null,
    expiresAt: null,
    maxRuns: 3,
  };
}

function heartbeatOnHost(cadence: ScheduleSummary["cadence"]): TestSchedule {
  return {
    id: "heartbeat-host-a",
    serverId: "host-a",
    serverName: "Host A",
    name: "Babysit",
    prompt: "Check status",
    cadence,
    target: { type: "agent", agentId: "agent-1" },
    status: "active",
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-01T00:00:00.000Z",
    nextRunAt: "2026-07-02T00:00:00.000Z",
    lastRunAt: null,
    pausedAt: null,
    expiresAt: null,
    maxRuns: null,
  };
}

function providerSnapshot(
  models: AgentModelDefinition[],
  status: ProviderSnapshotEntry["status"] = "ready",
): { entries: ProviderSnapshotEntry[] } {
  return {
    entries: [
      {
        provider: "mock",
        label: "Mock",
        status,
        enabled: true,
        fetchedAt: "2026-07-01T00:00:00.000Z",
        models,
        modes: MOCK_MODES,
        defaultModeId: "load-test",
      },
    ],
  };
}

function open(snapshot: Omit<ScheduleFormSnapshot, "hosts">) {
  return openScheduleForm({
    ...snapshot,
    hosts: HOSTS,
  });
}

function openWithHosts(snapshot: ScheduleFormSnapshot) {
  return openScheduleForm(snapshot);
}

function applyPreferences(form: ReturnType<typeof open>, preferences: FormPreferences) {
  form.applyPreferences(preferences);
}

describe("schedule form model", () => {
  it("never applies a template draft while editing a saved schedule", () => {
    const schedule = heartbeatOnHost({
      type: "cron",
      expression: "30 7 * * *",
      timezone: "Europe/London",
    });
    const form = open({
      mode: "edit",
      schedule,
      defaults: {
        projectTargets: PROJECT_TARGETS,
        initialDraft: {
          name: "Template",
          prompt: "Template instructions",
          cadence: { type: "cron", expression: "0 9 * * 1" },
        },
      },
    });
    expect(form.getState()).toMatchObject({
      name: schedule.name,
      prompt: schedule.prompt,
      cadence: schedule.cadence,
    });
    form.close();
  });
  it("seeds an explicit conversation only after its exact host and workspace arrive", () => {
    const form = open({
      mode: "create",
      defaults: {
        projectTargets: [],
        initialAgentTarget: {
          serverId: "host-b",
          workspaceId: "work-b",
          agentId: "agent",
          prompt: "Continue this task",
        },
      },
    });
    expect(form.getState()).toMatchObject({
      selectedServerId: "host-b",
      targetKind: "agent",
      selectedAgentId: "",
      prompt: "Continue this task",
      canSubmit: false,
    });
    form.applyAgents([
      {
        id: "agent",
        serverId: "host-b",
        workspaceId: "wrong",
        label: "same name",
        provider: "mock",
      },
    ]);
    expect(form.getState().selectedAgentId).toBe("");
    form.applyAgents([
      {
        id: "agent",
        serverId: "host-b",
        workspaceId: "work-b",
        label: "bound chat",
        provider: "mock",
      },
    ]);
    expect(form.getState()).toMatchObject({ selectedAgentId: "agent", canSubmit: true });
    form.applyAgents([]);
    expect(form.getState()).toMatchObject({ selectedAgentId: "", canSubmit: false });
  });

  it("does not restore the initial target over a deliberate host change or prompt draft", () => {
    const form = open({
      mode: "create",
      defaults: {
        projectTargets: [],
        initialAgentTarget: {
          serverId: "host-a",
          workspaceId: "work",
          agentId: "agent",
          prompt: "Seed",
        },
      },
    });
    form.setPrompt("Edited task");
    form.setHost("host-b");
    form.applyAgents([
      { id: "agent", serverId: "host-a", workspaceId: "work", label: "Chat", provider: "mock" },
    ]);
    expect(form.getState()).toMatchObject({
      selectedServerId: "host-b",
      selectedAgentId: "",
      prompt: "Edited task",
    });
  });
  it("keeps Ultra Code available in the schedule effort picker", () => {
    const model = "claude-opus-4-8";
    const form = open({
      mode: "edit",
      schedule: scheduleOnHost({
        serverId: "host-a",
        serverName: "Host A",
        cwd: "/repo/a",
        provider: "claude",
        model,
        thinkingOptionId: "ultracode",
      }),
      defaults: { serverId: null, projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    form.applyProviderSnapshot("host-a", {
      ...providerSnapshot([]),
      entries: [
        {
          provider: "claude",
          status: "ready",
          enabled: true,
          models: [
            {
              provider: "claude",
              id: model,
              label: "Opus 4.8",
              thinkingOptions: [
                { id: "high", label: "High" },
                {
                  id: "xhigh",
                  label: "Extra high",
                  metadata: { replacesThinkingOptionId: "ultracode" },
                },
              ],
            },
          ],
        },
      ],
    });
    expect(form.getState().selectedThinkingOptionId).toBe("ultracode");
    expect(form.getState().availableThinkingOptions.map((option) => option.id)).toContain(
      "ultracode",
    );
    form.setThinking("high");
    expect(form.getState().selectedThinkingOptionId).toBe("high");
    expect(form.getState().availableThinkingOptions.map((option) => option.id)).toContain(
      "ultracode",
    );
  });

  it("opens edit from the schedule host snapshot and completes that host resolution", () => {
    const previous = open({
      mode: "edit",
      schedule: scheduleOnHost({
        serverId: "host-a",
        serverName: "Host A",
        cwd: "/repo/a",
        model: "model-a",
      }),
      defaults: { serverId: null, projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    previous.applyProviderSnapshot("host-a", providerSnapshot(HOST_A_MODELS));
    previous.close();

    const form = open({
      mode: "edit",
      schedule: scheduleOnHost({
        serverId: "host-b",
        serverName: "Host B",
        cwd: "/repo/b",
        model: "model-b",
      }),
      defaults: { serverId: null, projectTargets: PROJECT_TARGETS, preferences: {} },
    });

    expect(form.getState()).toMatchObject({
      mode: "edit",
      selectedServerId: "host-b",
      workingDir: "/repo/b",
      selectedProvider: "mock",
      selectedModel: "model-b",
      selectedMode: "load-test",
      selectedThinkingOptionId: "high",
      projectDisplay: { label: "Project B" },
      selectedProjectOptionId: buildProjectOptionId("host-b", "project-b"),
      archiveOnFinish: false,
      isolation: "worktree",
      effectiveIsolation: "worktree",
      providerResolutionByServerId: { "host-b": "pending" },
      providerSnapshotRequest: {
        serverId: "host-b",
        cwd: "/repo/b",
      },
    });

    form.applyProviderSnapshot("host-b", providerSnapshot(HOST_B_MODELS));

    expect(form.getState()).toMatchObject({
      selectedServerId: "host-b",
      selectedModelDisplay: { label: "Model B" },
      selectedModeDisplay: { label: "Load test" },
      selectedThinkingDisplay: { label: "High" },
      providerResolutionByServerId: { "host-b": "complete" },
      providerSnapshotRequest: null,
    });
  });

  it("reconciles untouched thinking when a loading provider snapshot becomes ready", () => {
    const form = open({
      mode: "edit",
      schedule: scheduleOnHost({
        serverId: "host-b",
        serverName: "Host B",
        cwd: "/repo/b",
        model: "model-b",
        thinkingOptionId: null,
      }),
      defaults: { serverId: null, projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    const loadingModel = { ...HOST_B_MODELS[0] };
    delete loadingModel.thinkingOptions;
    delete loadingModel.defaultThinkingOptionId;

    form.applyProviderSnapshot("host-b", providerSnapshot([loadingModel], "loading"));
    expect(form.getState().selectedThinkingOptionId).toBe("");

    form.applyProviderSnapshot("host-b", providerSnapshot(HOST_B_MODELS));

    expect(form.getState()).toMatchObject({
      selectedModel: "model-b",
      selectedThinkingOptionId: "high",
      selectedThinkingDisplay: { label: "High" },
    });

    form.setThinking("low");
    form.applyProviderSnapshot("host-b", providerSnapshot(HOST_B_MODELS));
    expect(form.getState().selectedThinkingOptionId).toBe("low");
  });

  it("preserves per-model thinking across model switches and snapshot updates", () => {
    const form = open({
      mode: "edit",
      schedule: scheduleOnHost({
        serverId: "host-b",
        serverName: "Host B",
        cwd: "/repo/b",
        model: "model-b-legacy",
        thinkingOptionId: "low",
      }),
      defaults: { serverId: null, projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    form.applyProviderSnapshot("host-b", providerSnapshot(THINKING_MODELS));

    form.setModel("mock", "model-b");
    expect(form.getState().selectedThinkingOptionId).toBe("low");

    form.setThinking("high");
    form.setModel("mock", "model-c");
    expect(form.getState().selectedThinkingOptionId).toBe("low");

    form.setModel("mock", "model-b");
    expect(form.getState().selectedThinkingOptionId).toBe("high");

    form.setModel("mock", "model-b");
    expect(form.getState().selectedThinkingOptionId).toBe("high");

    form.applyProviderSnapshot("host-b", providerSnapshot(THINKING_MODELS));
    expect(form.getState().selectedThinkingOptionId).toBe("high");
  });

  it("opens create pristine after an edit instance closes", () => {
    const edit = open({
      mode: "edit",
      schedule: scheduleOnHost({
        serverId: "host-b",
        serverName: "Host B",
        cwd: "/repo/b",
        model: "model-b",
      }),
      defaults: { serverId: null, projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    edit.close();

    const create = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets: PROJECT_TARGETS, preferences: {} },
    });

    expect(create.getState()).toMatchObject({
      mode: "create",
      selectedServerId: "host-a",
      workingDir: "",
      selectedProvider: null,
      selectedModel: "",
      selectedMode: "",
      selectedThinkingOptionId: "",
      projectDisplay: null,
      selectedProjectOptionId: "",
      selectedModelDisplay: null,
      selectedThinkingDisplay: null,
      archiveOnFinish: true,
      isolation: "local",
      effectiveIsolation: "local",
      providerResolutionByServerId: {},
    });
  });

  it("discloses the model independently of project and workspace selection", () => {
    const form = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets: PROJECT_TARGETS, preferences: {} },
    });

    expect(form.getState().disclosure).toEqual({
      showProjectField: true,
      showWorkspaceField: false,
      showModelField: true,
      showThinkingField: false,
      showModeField: true,
      showIsolationField: false,
      showArchiveOnFinishField: false,
      showAgentTargetField: true,
    });

    form.setProject(buildProjectOptionId("host-a", "project-a"), { label: "Project A" });

    expect(form.getState().disclosure).toEqual({
      showProjectField: true,
      showWorkspaceField: false,
      showModelField: true,
      showThinkingField: false,
      showModeField: true,
      showIsolationField: true,
      showArchiveOnFinishField: true,
      showAgentTargetField: true,
    });

    form.applyProviderSnapshot("host-a", providerSnapshot(HOST_B_MODELS));
    form.setModel("mock", "model-b");

    expect(form.getState().disclosure).toEqual({
      showProjectField: true,
      showWorkspaceField: false,
      showModelField: true,
      showThinkingField: true,
      showModeField: true,
      showIsolationField: true,
      showArchiveOnFinishField: true,
      showAgentTargetField: true,
    });
  });

  it("offers isolation for a Git project before any workspace is opened", () => {
    const { projects } = buildProjects({
      hosts: [
        {
          serverId: "host-a",
          serverName: "Host A",
          isOnline: true,
          projects: [
            {
              projectId: "repo",
              projectKey: null,
              projectDisplayName: "Repo",
              projectCustomName: null,
              projectRootPath: "/tmp/repo",
              projectKind: "git",
            },
          ],
          workspaces: [],
        },
      ],
    });
    const projectTargets = buildScheduleProjectTargets(projects);
    const form = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets, preferences: {} },
    });
    form.setProject(projectTargets[0]!.optionId, { label: "Repo" });
    expect(form.getState().disclosure.showIsolationField).toBe(true);
    form.setIsolation("worktree");
    expect(form.getState().submitIsolation).toBe("worktree");
  });

  it("hides isolation unless the selected project can create a worktree", () => {
    const nonGitTarget = target({
      serverId: "host-a",
      projectKey: "plain-project",
      projectName: "Plain Project",
      cwd: "/tmp/plain",
      isGit: false,
    });
    const nonGit = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets: [nonGitTarget], preferences: {} },
    });

    nonGit.setProject(nonGitTarget.optionId, { label: "Plain Project" });

    expect(nonGit.getState().disclosure).toMatchObject({
      showIsolationField: false,
      showArchiveOnFinishField: true,
    });

    const gitTarget = target({
      serverId: "host-a",
      projectKey: "git-project",
      projectName: "Git Project",
      cwd: "/tmp/git",
      isGit: true,
    });
    const unsupportedHost = openWithHosts({
      mode: "create",
      hosts: [{ serverId: "host-a", label: "Host A" }],
      defaults: { serverId: "host-a", projectTargets: [gitTarget], preferences: {} },
    });

    unsupportedHost.setProject(gitTarget.optionId, { label: "Git Project" });

    expect(unsupportedHost.getState().disclosure).toMatchObject({
      showIsolationField: false,
      showArchiveOnFinishField: false,
    });
    expect(
      Object.prototype.hasOwnProperty.call(unsupportedHost.getState(), "submitIsolation"),
    ).toBe(true);
    expect(
      Object.prototype.hasOwnProperty.call(unsupportedHost.getState(), "submitArchiveOnFinish"),
    ).toBe(true);
    expect(
      (unsupportedHost.getState() as unknown as { submitIsolation?: string }).submitIsolation,
    ).toBeUndefined();
    expect(
      (unsupportedHost.getState() as unknown as { submitArchiveOnFinish?: boolean })
        .submitArchiveOnFinish,
    ).toBeUndefined();
  });

  it("shows modes for providers without selectable models", () => {
    const form = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets: PROJECT_TARGETS, preferences: {} },
    });

    form.setProject(buildProjectOptionId("host-a", "project-a"), { label: "Project A" });
    form.applyProviderSnapshot("host-a", providerSnapshot([]));
    form.setModel("mock", "");

    expect(form.getState()).toMatchObject({
      selectedProvider: "mock",
      selectedModel: "",
      disclosure: {
        showModeField: true,
        showThinkingField: false,
      },
    });
  });

  it("preserves stored worktree isolation until host resolution proves it unavailable", () => {
    const nonGitTarget = target({
      serverId: "host-b",
      projectKey: "plain-project",
      projectName: "Plain Project",
      cwd: "/repo/b",
      isGit: false,
    });
    const form = open({
      mode: "edit",
      schedule: scheduleOnHost({
        serverId: "host-b",
        serverName: "Host B",
        cwd: "/repo/b",
        model: "model-b",
      }),
      defaults: { serverId: null, projectTargets: [nonGitTarget], preferences: {} },
    });

    expect(form.getState()).toMatchObject({
      isolation: "worktree",
      effectiveIsolation: "worktree",
      canUseWorktreeIsolation: false,
      providerResolutionByServerId: { "host-b": "pending" },
    });

    form.applyProviderSnapshot("host-b", providerSnapshot(HOST_B_MODELS));

    expect(form.getState()).toMatchObject({
      isolation: "worktree",
      effectiveIsolation: "local",
      canUseWorktreeIsolation: false,
      providerResolutionByServerId: { "host-b": "complete" },
    });
  });

  it("displays a representable legacy interval without submitting a cadence change", () => {
    const form = open({
      mode: "edit",
      schedule: scheduleOnHost({
        serverId: "host-a",
        serverName: "Host A",
        cwd: "/repo/a",
        model: "model-a",
        cadence: { type: "every", everyMs: 60_000 },
      }),
      defaults: {
        serverId: null,
        projectTargets: PROJECT_TARGETS,
        preferences: {},
        timezone: "Europe/Madrid",
      },
    });

    expect(form.getState().cadence).toEqual({
      type: "cron",
      expression: "* * * * *",
      timezone: "Europe/Madrid",
    });
    form.setName("Renamed without touching cadence");

    expect(form.getState().submitCadence).toBeUndefined();
  });

  it("keeps one-shot cadence through unrelated edits and refuses recurring conversion", () => {
    const cadence = { type: "at", at: "2026-10-24T09:30:00-05:00" } as const;
    const form = open({
      mode: "edit",
      schedule: scheduleOnHost({
        serverId: "host-a",
        serverName: "Host A",
        cwd: "/repo/a",
        model: "model-a",
        cadence,
      }),
      defaults: {
        serverId: null,
        projectTargets: PROJECT_TARGETS,
        preferences: {},
        timezone: "Europe/Madrid",
      },
    });
    form.setName("Renamed without retiming");
    form.setCadence({ type: "cron", expression: "0 9 * * *", timezone: "UTC" });
    expect(form.getState().cadence).toEqual(cadence);
    expect(form.getState().submitCadence).toBeUndefined();
  });

  it("does not rewrite an unrepresentable legacy interval until cadence changes", () => {
    const originalCadence = { type: "every" as const, everyMs: 90 * 60_000 };
    const form = open({
      mode: "edit",
      schedule: scheduleOnHost({
        serverId: "host-a",
        serverName: "Host A",
        cwd: "/repo/a",
        model: "model-a",
        cadence: originalCadence,
      }),
      defaults: {
        serverId: null,
        projectTargets: PROJECT_TARGETS,
        preferences: {},
        timezone: "Europe/Madrid",
      },
    });

    expect(form.getState().cadence).toEqual({
      type: "cron",
      expression: "*/59 * * * *",
      timezone: "Europe/Madrid",
    });

    form.setName("Renamed without touching cadence");

    expect(form.getState().submitCadence).toBeUndefined();

    form.setCadence({
      type: "cron",
      expression: "0 9 * * *",
      timezone: "Europe/Madrid",
    });

    expect(form.getState().submitCadence).toEqual({
      type: "cron",
      expression: "0 9 * * *",
      timezone: "Europe/Madrid",
    });
  });

  it("requires a cron choice before updating a legacy heartbeat", () => {
    const form = open({
      mode: "edit",
      schedule: heartbeatOnHost({ type: "every", everyMs: 90 * 60_000 }),
      defaults: {
        serverId: null,
        projectTargets: PROJECT_TARGETS,
        preferences: {},
        timezone: "Europe/Madrid",
      },
    });

    expect(form.getState()).toMatchObject({ targetKind: "agent", canSubmit: false });

    form.setCadence({ type: "cron", expression: "0 9 * * *", timezone: "Europe/Madrid" });

    expect(form.getState()).toMatchObject({
      submitCadence: { type: "cron", expression: "0 9 * * *", timezone: "Europe/Madrid" },
      canSubmit: true,
    });
  });

  it("keeps a usage-reset heartbeat's cadence when editing other fields", () => {
    const reset = {
      type: "atReset" as const,
      connectionId: "p0",
      anchorResetsAt: "2026-07-02T00:00:00.000Z",
    };
    const form = open({
      mode: "edit",
      schedule: heartbeatOnHost(reset),
      defaults: { serverId: null, projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    expect(form.getState()).toMatchObject({
      cadence: reset,
      submitCadence: undefined,
      canSubmit: false,
    });

    form.setName("Renamed");
    expect(form.getState()).toMatchObject({ canSubmit: true, submitCadence: undefined });
    expect(form.getState().cadence).toEqual(reset);

    form.setCadence({ type: "cron", expression: "0 9 * * *" });
    expect(form.getState().cadence).toEqual(reset);
  });

  it("targets an existing agent on the selected host and clears it on a host change", () => {
    const form = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets: PROJECT_TARGETS, preferences: {} },
    });

    form.applyAgents([
      { id: "agent-1", serverId: "host-a", label: "Babysitter", provider: "mock" },
      { id: "agent-2", serverId: "host-b", label: "Elsewhere", provider: "mock" },
    ]);

    expect(form.getState().agentOptions).toEqual([
      expect.objectContaining({ id: "agent-1", label: "Babysitter" }),
    ]);

    // An agent from another host is not a legal choice for the selected host.
    form.setAgentTarget({ kind: "agent", agentId: "agent-2" });
    expect(form.getState().targetKind).toBe("new-agent");

    form.setAgentTarget({ kind: "agent", agentId: "agent-1" });
    form.setPrompt("Check status");

    expect(form.getState()).toMatchObject({
      targetKind: "agent",
      selectedAgentId: "agent-1",
      canSubmit: true,
      disclosure: {
        showAgentTargetField: true,
        showProjectField: false,
        showModelField: false,
      },
    });

    form.setAgentTarget({ kind: "new-agent" });

    expect(form.getState()).toMatchObject({
      targetKind: "new-agent",
      selectedAgentId: "",
      canSubmit: false,
    });

    form.setAgentTarget({ kind: "agent", agentId: "agent-1" });
    form.setHost("host-b");

    expect(form.getState()).toMatchObject({
      selectedServerId: "host-b",
      selectedAgentId: "",
      agentOptions: [expect.objectContaining({ id: "agent-2" })],
    });
  });

  it("lets an edited heartbeat be renamed without changing its cadence or prompt", () => {
    const form = open({
      mode: "edit",
      schedule: heartbeatOnHost({ type: "cron", expression: "0 9 * * *" }),
      defaults: { serverId: null, projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    expect(form.getState()).toMatchObject({ canSubmit: false, nameChanged: false });

    form.setName("Morning check");
    expect(form.getState()).toMatchObject({ canSubmit: true, nameChanged: true });

    form.setName("  Babysit ");
    expect(form.getState()).toMatchObject({ canSubmit: false, nameChanged: false });

    form.setName("");
    expect(form.getState()).toMatchObject({ canSubmit: true, nameChanged: true });
  });

  it("keeps an edited heartbeat's target kind and hides the target choice", () => {
    const form = open({
      mode: "edit",
      schedule: heartbeatOnHost({ type: "cron", expression: "0 9 * * *" }),
      defaults: { serverId: null, projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    form.applyAgents([
      { id: "agent-1", serverId: "host-a", label: "Babysitter", provider: "mock" },
    ]);

    form.setAgentTarget({ kind: "new-agent" });

    expect(form.getState()).toMatchObject({
      targetKind: "agent",
      disclosure: { showAgentTargetField: false },
    });
  });

  it("clears provider selection while resolving a different project", () => {
    const form = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    form.setPrompt("Run on a selected project.");
    form.setProject(buildProjectOptionId("host-a", "project-a"), { label: "Project A" });
    form.applyProviderSnapshot("host-a", providerSnapshot(HOST_A_MODELS));
    form.setModel("mock", "model-a");

    expect(form.getState()).toMatchObject({
      selectedServerId: "host-a",
      workingDir: "/repo/a",
      selectedProvider: "mock",
      selectedModel: "model-a",
      canSubmit: true,
    });

    form.setProject(buildProjectOptionId("host-b", "project-b"), { label: "Project B" });

    expect(form.getState()).toMatchObject({
      selectedServerId: "host-b",
      workingDir: "/repo/b",
      selectedProvider: null,
      selectedModel: "",
      modelSelectorProviders: [],
      canSubmit: false,
      providerResolutionByServerId: { "host-a": "complete", "host-b": "pending" },
      providerSnapshotRequest: { serverId: "host-b", cwd: "/repo/b" },
    });

    form.applyProviderSnapshot("host-b", providerSnapshot(HOST_B_MODELS));

    expect(form.getState()).toMatchObject({
      selectedServerId: "host-b",
      selectedProvider: null,
      selectedModel: "",
      providerResolutionByServerId: { "host-a": "complete", "host-b": "complete" },
      providerSnapshotRequest: null,
      modelSelectorProviders: [expect.objectContaining({ id: "mock", label: "Mock" })],
    });
  });

  it("applies new project targets without resetting selected values", () => {
    const projectA = PROJECT_TARGETS[0];
    const form = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets: [projectA], preferences: {} },
    });
    form.setName("Draft name");
    form.setPrompt("Draft prompt");
    form.setProject(projectA.optionId, { label: "Project A" });

    form.applyProjectTargets([
      projectA,
      target({
        serverId: "host-a",
        projectKey: "project-c",
        projectName: "Project C",
        cwd: "/repo/c",
      }),
    ]);

    expect(form.getState()).toMatchObject({
      name: "Draft name",
      prompt: "Draft prompt",
      selectedServerId: "host-a",
      workingDir: "/repo/a",
      projectDisplay: { label: "Project A" },
      selectedProjectOptionId: projectA.optionId,
      projectOptions: [
        {
          id: projectA.optionId,
          value: projectA.optionId,
          label: "Project A",
          testID: "schedule-project-option-project-a",
        },
        {
          id: buildProjectOptionId("host-a", "project-c"),
          value: buildProjectOptionId("host-a", "project-c"),
          label: "Project C",
          testID: "schedule-project-option-project-c",
        },
      ],
    });
  });

  it("hydrates an edited schedule's project label when its host targets arrive", () => {
    const form = open({
      mode: "edit",
      schedule: scheduleOnHost({
        serverId: "host-b",
        serverName: "Host B",
        cwd: "/repo/b",
        model: "model-b",
      }),
      defaults: { serverId: null, projectTargets: [], preferences: {} },
    });

    expect(form.getState().projectDisplay).toEqual({ label: "/repo/b" });

    form.applyProjectTargets(PROJECT_TARGETS);

    expect(form.getState()).toMatchObject({
      projectDisplay: { label: "Project B" },
      selectedProjectOptionId: buildProjectOptionId("host-b", "project-b"),
    });
  });

  it("hydrates late create preferences without overwriting user changes or edited schedules", () => {
    const savedPreferences: FormPreferences = {
      provider: "mock",
      providerPreferences: {
        mock: {
          model: "model-b",
          mode: "load-test",
          thinkingByModel: { "model-b": "high" },
        },
      },
      isolation: "worktree",
    };

    const create = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    create.applyProviderSnapshot("host-a", providerSnapshot(ALL_MODELS));

    applyPreferences(create, savedPreferences);

    expect(create.getState()).toMatchObject({
      selectedProvider: "mock",
      selectedModel: "model-b",
      selectedMode: "load-test",
      selectedThinkingOptionId: "high",
      isolation: "worktree",
    });

    const userEdited = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    userEdited.applyProviderSnapshot("host-a", providerSnapshot(ALL_MODELS));
    userEdited.setModel("mock", "model-a");
    userEdited.setIsolation("local");

    applyPreferences(userEdited, savedPreferences);

    expect(userEdited.getState()).toMatchObject({
      selectedProvider: "mock",
      selectedModel: "model-a",
      isolation: "local",
    });

    const edit = open({
      mode: "edit",
      schedule: scheduleOnHost({
        serverId: "host-a",
        serverName: "Host A",
        cwd: "/repo/a",
        model: "model-a",
      }),
      defaults: { serverId: null, projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    edit.applyProviderSnapshot("host-a", providerSnapshot(ALL_MODELS));

    applyPreferences(edit, { ...savedPreferences, isolation: "local" });

    expect(edit.getState()).toMatchObject({
      selectedProvider: "mock",
      selectedModel: "model-a",
      selectedMode: "load-test",
      isolation: "worktree",
    });
  });

  it("selects a project workspace and resets it when the project changes", () => {
    const projectA = target({
      serverId: "host-a",
      projectKey: "project-a",
      projectName: "Project A",
      cwd: "/repo/a",
      workspaces: [
        workspace({
          id: "wa-root",
          name: "Project A",
          directory: "/repo/a",
          workspaceKind: "local_checkout",
        }),
        workspace({
          id: "wa-feature",
          name: "Feature branch",
          directory: "/repo/a/worktrees/feature",
        }),
      ],
    });
    const projectB = target({
      serverId: "host-a",
      projectKey: "project-b",
      projectName: "Project B",
      cwd: "/repo/b",
      workspaces: [
        workspace({
          id: "wb-root",
          name: "Project B",
          directory: "/repo/b",
          workspaceKind: "local_checkout",
        }),
        workspace({ id: "wb-fix", name: "Fix branch", directory: "/repo/b/worktrees/fix" }),
      ],
    });
    const form = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets: [projectA, projectB], preferences: {} },
    });

    form.setProject(projectA.optionId, { label: "Project A" });

    expect(form.getState()).toMatchObject({
      selectedWorkspaceId: "wa-root",
      selectedWorkspaceDisplay: { label: "Project A" },
      submitCwd: "/repo/a",
      disclosure: { showWorkspaceField: true },
    });
    expect(form.getState().workspaceOptions.map((entry) => entry.testID)).toEqual([
      "schedule-workspace-option-wa-root",
      "schedule-workspace-option-wa-feature",
    ]);

    form.setWorkspace("wa-feature");

    expect(form.getState()).toMatchObject({
      selectedWorkspaceId: "wa-feature",
      selectedWorkspaceDisplay: { label: "Feature branch" },
      submitCwd: "/repo/a/worktrees/feature",
    });

    // A different project owns different workspaces; the old choice cannot carry over.
    form.setProject(projectB.optionId, { label: "Project B" });

    expect(form.getState().selectedWorkspaceId).toBe("wb-root");
    expect(form.getState().submitCwd).toBe("/repo/b");
    expect(form.getState().workspaceOptions.map((entry) => entry.id)).toEqual([
      "wb-root",
      "wb-fix",
    ]);
  });

  it("keeps the project root when there is no workspace choice", () => {
    const single = target({
      serverId: "host-a",
      projectKey: "project-a",
      projectName: "Project A",
      cwd: "/repo/a",
      workspaces: [workspace({ id: "wa-root", name: "Project A", directory: "/repo/a" })],
    });
    const form = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets: [single], preferences: {} },
    });

    form.setProject(single.optionId, { label: "Project A" });

    expect(form.getState()).toMatchObject({
      selectedWorkspaceId: "wa-root",
      submitCwd: "/repo/a",
      disclosure: { showWorkspaceField: false },
    });

    const noWorkspaces = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    noWorkspaces.setProject(buildProjectOptionId("host-a", "project-a"), { label: "Project A" });

    expect(noWorkspaces.getState()).toMatchObject({
      selectedWorkspaceId: "",
      selectedWorkspaceDisplay: null,
      submitCwd: "/repo/a",
      disclosure: { showWorkspaceField: false },
    });
  });

  it("hydrates an edit whose stored cwd is a workspace directory", () => {
    const projectB = target({
      serverId: "host-b",
      projectKey: "project-b",
      projectName: "Project B",
      cwd: "/repo/b",
      workspaces: [
        workspace({
          id: "wb-root",
          name: "Project B",
          directory: "/repo/b",
          workspaceKind: "local_checkout",
        }),
        workspace({ id: "wb-fix", name: "Fix branch", directory: "/repo/b/worktrees/fix" }),
      ],
    });
    const form = open({
      mode: "edit",
      schedule: scheduleOnHost({
        serverId: "host-b",
        serverName: "Host B",
        cwd: "/repo/b/worktrees/fix",
        model: "model-b",
      }),
      defaults: { serverId: null, projectTargets: [projectB], preferences: {} },
    });

    expect(form.getState()).toMatchObject({
      selectedServerId: "host-b",
      selectedWorkspaceId: "wb-fix",
      selectedWorkspaceDisplay: { label: "Fix branch" },
      submitCwd: "/repo/b/worktrees/fix",
      projectDisplay: { label: "Project B" },
      selectedProjectOptionId: buildProjectOptionId("host-b", "project-b"),
      canUseWorktreeIsolation: true,
    });
  });

  it("re-resolves a workspace cwd when project targets arrive late", () => {
    const projectB = target({
      serverId: "host-b",
      projectKey: "project-b",
      projectName: "Project B",
      cwd: "/repo/b",
      workspaces: [
        workspace({
          id: "wb-root",
          name: "Project B",
          directory: "/repo/b",
          workspaceKind: "local_checkout",
        }),
        workspace({ id: "wb-fix", name: "Fix branch", directory: "/repo/b/worktrees/fix" }),
      ],
    });
    const form = open({
      mode: "edit",
      schedule: scheduleOnHost({
        serverId: "host-b",
        serverName: "Host B",
        cwd: "/repo/b/worktrees/fix",
        model: "model-b",
      }),
      defaults: { serverId: null, projectTargets: [], preferences: {} },
    });

    expect(form.getState()).toMatchObject({
      projectDisplay: { label: "/repo/b/worktrees/fix" },
      submitCwd: "/repo/b/worktrees/fix",
      workspaceOptions: [],
      disclosure: { showWorkspaceField: false },
    });

    form.applyProjectTargets([projectB]);

    expect(form.getState()).toMatchObject({
      projectDisplay: { label: "Project B" },
      selectedWorkspaceId: "wb-fix",
      submitCwd: "/repo/b/worktrees/fix",
      disclosure: { showWorkspaceField: true },
    });
  });

  it("applies an agent profile to provider, model, mode and thinking", () => {
    const form = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    form.setProject(buildProjectOptionId("host-a", "project-a"), { label: "Project A" });
    form.setPrompt("Run the profile.");
    form.applyProviderSnapshot("host-a", providerSnapshot(THINKING_MODELS));

    form.applyAgentProfile({
      provider: "mock",
      modelId: "model-b",
      modeId: "load-test",
      thinkingOptionId: "high",
      options: {},
      systemPrompt: "",
    });

    expect(form.getState()).toMatchObject({
      selectedProvider: "mock",
      selectedModel: "model-b",
      selectedMode: "load-test",
      selectedThinkingOptionId: "high",
      selectedModelDisplay: { label: "Model B" },
      selectedModeDisplay: { label: "Load test" },
      selectedThinkingDisplay: { label: "High" },
      canSubmit: true,
    });

    // A profile naming a mode the provider does not offer falls back to its default.
    form.applyAgentProfile({
      provider: "mock",
      modelId: "model-c",
      modeId: "retired-mode",
      thinkingOptionId: "low",
      options: {},
      systemPrompt: "",
    });

    expect(form.getState()).toMatchObject({
      selectedModel: "model-c",
      selectedMode: "load-test",
      selectedThinkingOptionId: "low",
    });
  });

  it("blocks submit until a run directory resolves", () => {
    const form = open({
      mode: "create",
      defaults: { serverId: "host-a", projectTargets: PROJECT_TARGETS, preferences: {} },
    });
    form.setPrompt("Summarize the project.");

    expect(form.getState().canSubmit).toBe(false);

    form.setProject(buildProjectOptionId("host-a", "project-a"), { label: "Project A" });
    form.applyProviderSnapshot("host-a", providerSnapshot(HOST_A_MODELS));
    form.setModel("mock", "model-a");

    expect(form.getState()).toMatchObject({ submitCwd: "/repo/a", canSubmit: true });
  });
});

it("explains a missing project without resetting task drafts", () => {
  const form = open({
    mode: "create",
    defaults: { serverId: "host-a", projectTargets: PROJECT_TARGETS, preferences: {} },
  });
  form.setPrompt("Keep this task draft");
  form.applyProviderSnapshot("host-a", providerSnapshot(HOST_A_MODELS));
  form.setModel("mock", "model-a");
  expect(scheduleFormBlocker(form.getState())).toBe("chooseProject");
  expect(form.getState().canSubmit).toBe(false);
  form.setProject(buildProjectOptionId("host-a", "project-a"), { label: "Project A" });
  expect(form.getState().prompt).toBe("Keep this task draft");
  form.applyProviderSnapshot("host-a", providerSnapshot(HOST_A_MODELS));
  form.setModel("mock", "model-a");
  expect(scheduleFormBlocker(form.getState())).toBeNull();
  expect(form.getState().canSubmit).toBe(true);
});

it("explains an unchanged heartbeat without claiming its cadence is invalid", () => {
  const form = open({
    mode: "edit",
    schedule: heartbeatOnHost({ type: "cron", expression: "0 9 * * *", timezone: "UTC" }),
    defaults: { serverId: null, projectTargets: PROJECT_TARGETS, preferences: {} },
  });
  expect(form.getState().canSubmit).toBe(false);
  expect(scheduleFormBlocker(form.getState())).toBe("makeChanges");
});
