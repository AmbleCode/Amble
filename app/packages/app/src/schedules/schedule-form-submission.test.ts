import {
  buildScheduleContextFromSubmission,
  buildScheduleContextFromUpdate,
} from "./schedule-form-submission";
import type { AgentModelDefinition, ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { describe, expect, it } from "vitest";
import { buildTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import { buildProjectOptionId, type ScheduleProjectTarget } from "./schedule-project-targets";
import { openScheduleForm, scheduleFormBlocker } from "./schedule-form-model";
import {
  buildCreateScheduleAgentTarget,
  buildCreateScheduleNewAgentTarget,
  buildUpdateScheduleNewAgentConfig,
  buildSchedulePromptSubmission,
  resolveScheduleMaxRuns,
  resolveScheduleNewAgentSelection,
} from "./schedule-form-submission";

const HOSTS = [
  { serverId: "host-a", label: "Host A", supportsWorkspaceMultiplicity: true },
] as const;

const MODEL_B: AgentModelDefinition = {
  provider: "mock",
  id: "model-b",
  label: "Model B",
  isDefault: true,
  defaultThinkingOptionId: "high",
  thinkingOptions: [
    { id: "low", label: "Low" },
    { id: "high", label: "High", isDefault: true },
  ],
};

const PROVIDER_ENTRIES: ProviderSnapshotEntry[] = [
  {
    provider: "mock",
    label: "Mock",
    status: "ready",
    enabled: true,
    fetchedAt: "2026-07-01T00:00:00.000Z",
    models: [MODEL_B],
    modes: [{ id: "load-test", label: "Load test" }],
    defaultModeId: "load-test",
  },
];

const TARGET: ScheduleProjectTarget = {
  optionId: buildProjectOptionId("host-a", "project-a"),
  serverId: "host-a",
  serverName: "Host A",
  projectViewKey: "project-a",
  projectName: "Project A",
  cwd: "/repo/a",
  isGit: true,
  workspaces: [
    {
      id: "wa-root",
      name: "Project A",
      directory: "/repo/a",
      workspaceKind: "local_checkout",
      currentBranch: "main",
    },
    {
      id: "wa-feature",
      name: "Feature branch",
      directory: "/repo/a/worktrees/feature",
      workspaceKind: "worktree",
      currentBranch: "feature/x",
    },
  ],
};

function openCreate() {
  return openScheduleForm({
    mode: "create",
    hosts: HOSTS,
    defaults: { serverId: "host-a", projectTargets: [TARGET], preferences: {} },
  });
}

function editSchedule(cwd: string): ScheduleSummary {
  return {
    id: "schedule-1",
    name: "Nightly",
    prompt: "Run the schedule",
    cadence: { type: "cron", expression: "0 9 * * *" },
    target: {
      type: "new-agent",
      config: {
        provider: "mock",
        cwd,
        model: "model-b",
        modeId: "load-test",
        thinkingOptionId: "high",
        archiveOnFinish: true,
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

describe("schedule form submission", () => {
  it("sends the prompt as typed, independently of the provider mode", () => {
    const form = openCreate();
    form.setProject(TARGET.optionId, { label: "Project A" });
    form.applyProviderSnapshot("host-a", { entries: PROVIDER_ENTRIES });
    form.setModel("mock", "model-b");
    form.setPrompt("Run the schedule");
    form.setSessionMode("load-test");
    form.applyProviderSnapshot("host-a", { entries: PROVIDER_ENTRIES });
    const submission = buildSchedulePromptSubmission(form.getState());
    expect(submission).toEqual({ prompt: "Run the schedule" });
    expect(buildCreateScheduleNewAgentTarget({ state: form.getState() })?.config.modeId).toBe(
      "load-test",
    );
    const edit = openScheduleForm({
      mode: "edit",
      schedule: { ...editSchedule("/repo/a"), ...submission },
      hosts: HOSTS,
      defaults: { serverId: "host-a", projectTargets: [TARGET] },
    });
    expect(edit.getState()).toMatchObject({
      prompt: "Run the schedule",
      selectedMode: "load-test",
    });
    expect(buildSchedulePromptSubmission(edit.getState())).toEqual(submission);
  });

  it("lets a heartbeat edit its task text, and refuses an emptied task", () => {
    const form = openScheduleForm({
      mode: "edit",
      schedule: {
        ...editSchedule("/repo/a"),
        target: { type: "agent", agentId: "existing-agent" },
        prompt: buildTaskModePrompt({ text: "Check status", mode: "ask" }),
        taskMode: "ask",
      },
      hosts: HOSTS,
      defaults: { serverId: "host-a", projectTargets: [TARGET] },
    });
    form.setPrompt("Check status and summarize");
    expect(form.getState()).toMatchObject({
      canSubmit: true,
      promptChanged: true,
      submitCadence: undefined,
    });
    // A saved schedule's old guidance is stripped; the edited task is sent as typed.
    expect(buildSchedulePromptSubmission(form.getState())).toEqual({
      prompt: "Check status and summarize",
    });
    form.setPrompt("   ");
    expect(form.getState().canSubmit).toBe(false);
    expect(scheduleFormBlocker(form.getState())).toBe("describeTask");
    form.setPrompt("Check status");
    expect(form.getState()).toMatchObject({ canSubmit: false, promptChanged: false });
  });

  it("maps the chosen workspace and agent profile into the create payload", () => {
    const form = openCreate();
    form.setProject(TARGET.optionId, { label: "Project A" });
    form.applyProviderSnapshot("host-a", { entries: PROVIDER_ENTRIES });
    form.applyAgentProfile({
      provider: "mock",
      modelId: "model-b",
      modeId: "load-test",
      thinkingOptionId: "high",
      options: {},
      systemPrompt: "",
    });
    form.setWorkspace("wa-feature");
    form.setName("Nightly");
    form.setPrompt("Run nightly");
    form.setIsolation("worktree");
    form.setArchiveOnFinish(false);
    form.setCadence({ type: "cron", expression: "0 9 * * *", timezone: "UTC" });

    const state = form.getState();
    expect(state).toMatchObject({
      submitCwd: "/repo/a/worktrees/feature",
      selectedProvider: "mock",
      selectedWorkspaceId: "wa-feature",
      canSubmit: true,
    });

    expect(buildCreateScheduleNewAgentTarget({ state, title: state.name.trim() })).toEqual({
      type: "new-agent",
      config: {
        provider: "mock",
        cwd: "/repo/a/worktrees/feature",
        model: "model-b",
        modeId: "load-test",
        thinkingOptionId: "high",
        archiveOnFinish: false,
        isolation: "worktree",
        title: "Nightly",
      },
    });
  });

  it("maps the same selection into the update payload with nullable fields", () => {
    const form = openCreate();
    form.setProject(TARGET.optionId, { label: "Project A" });
    form.applyProviderSnapshot("host-a", { entries: PROVIDER_ENTRIES });
    form.applyAgentProfile({
      provider: "mock",
      modelId: "model-b",
      modeId: "load-test",
      thinkingOptionId: "high",
      options: {},
      systemPrompt: "",
    });
    form.setWorkspace("wa-feature");
    form.setIsolation("worktree");

    expect(buildUpdateScheduleNewAgentConfig(form.getState())).toEqual({
      provider: "mock",
      cwd: "/repo/a/worktrees/feature",
      model: "model-b",
      modeId: "load-test",
      thinkingOptionId: "high",
      archiveOnFinish: true,
      isolation: "worktree",
    });
  });

  it("round-trips an edit whose stored cwd is a workspace directory", () => {
    const form = openScheduleForm({
      mode: "edit",
      schedule: editSchedule("/repo/a/worktrees/feature"),
      hosts: HOSTS,
      defaults: { serverId: null, projectTargets: [TARGET], preferences: {} },
    });
    form.applyProviderSnapshot("host-a", { entries: PROVIDER_ENTRIES });

    const update = buildUpdateScheduleNewAgentConfig(form.getState());

    expect(update).toMatchObject({
      cwd: "/repo/a/worktrees/feature",
      provider: "mock",
      model: "model-b",
    });
  });

  it("returns null until a provider and run directory resolve", () => {
    const form = openCreate();

    expect(resolveScheduleNewAgentSelection(form.getState())).toBeNull();
    expect(buildCreateScheduleNewAgentTarget({ state: form.getState() })).toBeNull();
    expect(buildUpdateScheduleNewAgentConfig(form.getState())).toBeNull();

    form.setProject(TARGET.optionId, { label: "Project A" });

    expect(resolveScheduleNewAgentSelection(form.getState())).toBeNull();

    form.applyProviderSnapshot("host-a", { entries: PROVIDER_ENTRIES });
    form.applyAgentProfile({
      provider: "mock",
      modelId: "model-b",
      modeId: "load-test",
      thinkingOptionId: "high",
      options: {},
      systemPrompt: "",
    });

    expect(resolveScheduleNewAgentSelection(form.getState())).toMatchObject({
      cwd: "/repo/a",
      provider: "mock",
    });
  });

  it("builds an existing-agent target only once an agent is chosen", () => {
    const form = openCreate();
    form.applyAgents([
      { id: "agent-1", serverId: "host-a", label: "Babysitter", provider: "mock" },
    ]);

    expect(buildCreateScheduleAgentTarget(form.getState())).toBeNull();

    form.setAgentTarget({ kind: "agent", agentId: "agent-1" });

    expect(buildCreateScheduleAgentTarget(form.getState())).toEqual({
      type: "agent",
      agentId: "agent-1",
    });
  });

  it("parses a positive run limit and ignores the rest", () => {
    expect(resolveScheduleMaxRuns("3")).toBe(3);
    expect(resolveScheduleMaxRuns("0")).toBeNull();
    expect(resolveScheduleMaxRuns("")).toBeNull();
    expect(resolveScheduleMaxRuns("unlimited")).toBeNull();
  });
});

describe("starting from another task's result", () => {
  it.each([
    ["", undefined, {}],
    ["a", "a", {}],
    ["b", "a", { contextFrom: "b" }],
    ["", "a", { contextFrom: null }],
  ])("editing with %j chosen and %j saved sends %j", (contextFrom, saved, expected) => {
    expect(buildScheduleContextFromUpdate({ contextFrom }, saved)).toEqual(expected);
  });

  it.each([
    ["", {}],
    ["a", { contextFrom: "a" }],
  ])("creating with %j chosen sends %j", (contextFrom, expected) => {
    expect(buildScheduleContextFromSubmission({ contextFrom }, undefined)).toEqual(expected);
  });
});
