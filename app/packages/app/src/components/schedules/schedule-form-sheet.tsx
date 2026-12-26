// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useTranslation } from "react-i18next";
import equal from "fast-deep-equal";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import type { LucideIcon } from "lucide-react-native";
import Brain from "lucide-react-native/icons/brain";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import Folder from "lucide-react-native/icons/folder";
import GitBranch from "lucide-react-native/icons/git-branch";
import Monitor from "lucide-react-native/icons/monitor";
import Settings from "lucide-react-native/icons/settings";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import UserPlus from "lucide-react-native/icons/user-plus";
import { StyleSheet } from "react-native-unistyles";
import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import type { ScheduleCadence, ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { useStoreWithEqualityFn } from "zustand/traditional";
import type {
  AgentProfileApplyTarget,
  AgentProfilePicker,
  MaterializedAgentProfile,
} from "@/agent-profiles";
import { useAgentProfilePicker } from "@/agent-profiles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { ComboboxItem } from "@/components/ui/combobox";
import { Button } from "@/components/ui/button";
import { CombinedModelSelector } from "@/components/combined-model-selector";
import { HostStatusIcon } from "@/hosts/host-status-icon";
import { createControlGeometry, type ControlSize } from "@/components/ui/control-geometry";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { useProviderIcon } from "@/components/provider-icons";
import {
  CadenceCronEditor,
  CadenceEditor,
  CadenceFields,
  useCadenceController,
} from "@/components/schedules/cadence-editor";
import {
  SelectField,
  SelectFieldTrigger,
  type SelectFieldDisplay,
  type SelectFieldOption,
  type SelectFieldRenderOptionInput,
} from "@/components/ui/select-field";
import { formatThinkingOptionLabel } from "@/agent-controls/labels";
import {
  mergeProviderPreferences,
  useFormPreferences,
  type FormPreferences,
} from "@/hooks/use-form-preferences";
import { useScheduleMutations } from "@/hooks/use-schedule-mutations";
import { useAggregatedAgents } from "@/hooks/use-aggregated-agents";
import { useProjects } from "@/hooks/use-projects";
import { useHosts } from "@/runtime/host-runtime";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";
import { buildScheduleProjectTargets } from "@/schedules/schedule-project-targets";
import {
  buildCreateScheduleAgentTarget,
  buildCreateScheduleNewAgentTarget,
  buildUpdateScheduleNewAgentConfig,
  buildSchedulePromptSubmission,
  resolveScheduleMaxRuns,
  resolveScheduleNewAgentSelection,
} from "@/schedules/schedule-form-submission";
import {
  buildScheduleContextFromSubmission,
  buildScheduleContextFromUpdate,
} from "@/schedules/schedule-form-submission";
import { ScheduleContextFromField } from "@/components/schedules/schedule-context-from-field";
import { useScheduleFormModel } from "@/schedules/use-schedule-form-model";
import { useScheduleFormProviderSnapshot } from "@/schedules/use-schedule-form-provider-snapshot";
import { scheduleFormBlocker } from "@/schedules/schedule-form-model";
import type {
  ScheduleFormAgentOption,
  ScheduleFormDisplay,
  ScheduleFormHost,
  ScheduleFormModel,
  ScheduleFormSnapshot,
  ScheduleFormState,
  InitialScheduleAgentTarget,
  InitialScheduleDraft,
} from "@/schedules/schedule-form-model";
import { validateCron } from "@/utils/schedule-format";
import { toErrorMessage } from "@/utils/error-messages";
import { getDeviceTimeZone } from "@/utils/device-timezone";

export interface ScheduleFormSheetProps {
  serverId?: string;
  visible: boolean;
  onClose: () => void;
  mode: "create" | "edit";
  schedule?: ScheduleSummary;
  initialAgentTarget?: InitialScheduleAgentTarget;
  initialDraft?: InitialScheduleDraft;
  /** A caller can recheck its saved association at the explicit submit boundary. */
  validateInitialAgentTarget?: () => Promise<void>;
  /** COMPAT(botRunTarget): Bot-scoped forms offer this computer or Amble Cloud. */
  allowBotRunOn?: boolean;
}

function requireCronCadence(
  cadence: Extract<ScheduleCadence, { type: "cron" }> | undefined,
): Extract<ScheduleCadence, { type: "cron" }> {
  if (!cadence) {
    throw new Error("Choose a cron cadence before creating this schedule");
  }
  return cadence;
}

function resolveCreateServerId(input: {
  mode: "create" | "edit";
  serverId: string | null | undefined;
  hosts: readonly ScheduleFormHost[];
}): string | null {
  if (input.mode === "edit") {
    return input.serverId ?? null;
  }
  if (input.serverId !== undefined) {
    return input.serverId;
  }
  if (input.hosts.length === 1) {
    return input.hosts[0]?.serverId ?? null;
  }
  return null;
}

function buildScheduleHostOptionTestId(serverId: string): string {
  return `schedule-host-option-${serverId}`;
}

function buildThinkingOptionTestId(optionId: string): string {
  return `schedule-thinking-option-${optionId}`;
}

/** Sentinel for the "starts a new agent" row in the agent target select. */
const NEW_AGENT_TARGET_OPTION_ID = "new-agent";

function buildAgentTargetOptionTestId(agentId: string): string {
  return `schedule-agent-option-${agentId}`;
}

/** Editing an existing-agent schedule shows its target read-only, never the picker. */
function isEditingExistingAgentTarget(state: ScheduleFormState): boolean {
  return state.mode === "edit" && state.targetKind === "agent";
}

function openKey(props: ScheduleFormSheetProps): string {
  if (props.mode === "edit") {
    return `edit:${props.serverId ?? ""}:${props.schedule?.id ?? ""}`;
  }
  return `create:${props.initialAgentTarget?.serverId ?? props.serverId ?? ""}:${props.initialAgentTarget?.agentId ?? ""}`;
}

function selectScheduleHosts(
  hosts: readonly { serverId: string; label: string; hostname?: string | null }[],
): (state: ReturnType<typeof useSessionStore.getState>) => ScheduleFormHost[] {
  return (state) =>
    hosts.map((host) => ({
      serverId: host.serverId,
      label: hostDisplayName(host),
      supportsWorkspaceMultiplicity:
        state.sessions[host.serverId]?.serverInfo?.features?.workspaceMultiplicity === true,
      supportsBotRunTarget:
        state.sessions[host.serverId]?.serverInfo?.features?.botRunTarget === true,
    }));
}

function buildSnapshot(input: {
  mode: "create" | "edit";
  serverId: string | undefined;
  schedule: ScheduleSummary | undefined;
  hosts: readonly ScheduleFormHost[];
  projectTargets: ReturnType<typeof buildScheduleProjectTargets>;
  preferences: FormPreferences;
  timezone: string;
  initialAgentTarget?: InitialScheduleAgentTarget;
  initialDraft?: InitialScheduleDraft;
}): ScheduleFormSnapshot {
  const schedule = input.schedule
    ? { ...input.schedule, serverId: input.serverId, serverName: undefined }
    : undefined;
  return {
    mode: input.mode,
    schedule,
    hosts: input.hosts,
    defaults: {
      serverId: resolveCreateServerId({
        mode: input.mode,
        serverId: input.serverId,
        hosts: input.hosts,
      }),
      ...(input.initialAgentTarget ? { initialAgentTarget: input.initialAgentTarget } : {}),
      projectTargets: input.projectTargets,
      preferences: input.preferences,
      timezone: input.timezone,
      ...(input.initialAgentTarget ? { initialAgentTarget: input.initialAgentTarget } : {}),
      ...(input.initialDraft ? { initialDraft: input.initialDraft } : {}),
    },
  };
}

function updateSelectionPreferences(input: {
  preferences: FormPreferences;
  provider: AgentProvider;
  model: string;
  mode: string;
  thinkingOptionId: string;
  isolation: "local" | "worktree";
}): FormPreferences {
  const model = input.model.trim();
  const mode = input.mode.trim();
  const thinkingOptionId = input.thinkingOptionId.trim();
  return {
    ...mergeProviderPreferences({
      preferences: input.preferences,
      provider: input.provider,
      updates: {
        model: model || undefined,
        mode: mode || undefined,
        ...(model && thinkingOptionId ? { thinkingByModel: { [model]: thinkingOptionId } } : {}),
      },
    }),
    isolation: input.isolation,
  };
}

export function ScheduleFormSheet(props: ScheduleFormSheetProps): ReactElement | null {
  const [renderedProps, setRenderedProps] = useState<ScheduleFormSheetProps | null>(() =>
    props.visible ? props : null,
  );
  const [sheetVisible, setSheetVisible] = useState(props.visible);
  const livePropsRef = useRef(props);
  const closeRequestedRef = useRef(false);
  livePropsRef.current = props;

  useEffect(() => {
    if (props.visible) {
      if (closeRequestedRef.current) {
        return;
      }
      setRenderedProps(props);
      setSheetVisible(true);
      return;
    }
    if (renderedProps) {
      setSheetVisible(false);
    }
  }, [props, renderedProps]);

  const requestClose = useCallback(() => {
    closeRequestedRef.current = true;
    setSheetVisible(false);
  }, []);

  const handleDismiss = useCallback(() => {
    const dismissedProps = livePropsRef.current;
    closeRequestedRef.current = false;
    setRenderedProps(null);
    setSheetVisible(false);
    if (dismissedProps.visible) {
      dismissedProps.onClose();
    }
  }, []);

  if (!renderedProps) {
    return null;
  }

  return (
    <OpenScheduleFormSheet
      key={openKey(renderedProps)}
      {...renderedProps}
      visible={sheetVisible}
      onClose={requestClose}
      onDismiss={handleDismiss}
    />
  );
}

function OpenScheduleFormSheet({
  serverId,
  visible,
  onClose,
  onDismiss,
  mode,
  schedule,
  initialAgentTarget,
  initialDraft,
  validateInitialAgentTarget,
  allowBotRunOn,
}: ScheduleFormSheetProps & { onDismiss: () => void }): ReactElement {
  const { t } = useTranslation();
  const controlSize: ControlSize = "md";
  const { projects } = useProjects();
  const hostProfiles = useHosts();
  const hosts = useStoreWithEqualityFn(
    useSessionStore,
    useMemo(() => selectScheduleHosts(hostProfiles), [hostProfiles]),
    equal,
  );
  const { preferences, updatePreferences } = useFormPreferences();
  const projectTargets = useMemo(() => buildScheduleProjectTargets(projects), [projects]);
  const timezone = useMemo(getDeviceTimeZone, []);
  const snapshot = useMemo(
    () =>
      buildSnapshot({
        mode,
        serverId,
        schedule,
        hosts,
        projectTargets,
        preferences,
        timezone,
        initialAgentTarget: mode === "create" ? initialAgentTarget : undefined,
        initialDraft,
      }),
    [
      hosts,
      mode,
      preferences,
      projectTargets,
      schedule,
      serverId,
      timezone,
      initialAgentTarget,
      initialDraft,
    ],
  );
  const model = useScheduleFormModel(snapshot);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const providerSnapshot = useScheduleFormProviderSnapshot(model, state);
  const { agents } = useAggregatedAgents({ includeArchived: true });
  const agentDirectory = useMemo<ScheduleFormAgentOption[]>(
    () =>
      agents
        .filter((agent) => !agent.archivedAt)
        .map((agent) => ({
          id: agent.id,
          serverId: agent.serverId,
          workspaceId: agent.workspaceId,
          label: agent.title?.trim() || "Untitled agent",
          provider: agent.provider,
        })),
    [agents],
  );
  useEffect(() => {
    model.applyAgents(agentDirectory);
  }, [agentDirectory, model]);
  const mutationServerId = state.selectedServerId ?? serverId ?? "";
  const { createSchedule, updateSchedule, isCreating, isUpdating } = useScheduleMutations({
    serverId: mutationServerId,
  });

  const isSubmitting = isCreating || isUpdating;
  const submitPending = useRef(false);
  const [checkingTarget, setCheckingTarget] = useState(false);
  const [uncertainCreation, setUncertainCreation] = useState(false);
  const cadenceError =
    state.cadence.type === "cron" ? validateCron(state.cadence.expression) : null;
  // A partial or out-of-range Time edit never rewrites the cadence, so it must block submit here.
  const [timeError, setTimeError] = useState<string | null>(null);
  const canSubmit =
    state.canSubmit &&
    cadenceError === null &&
    timeError === null &&
    !isSubmitting &&
    !checkingTarget &&
    !uncertainCreation;
  const agentTargetLabel = useMemo(() => {
    const agentId =
      schedule?.target.type === "agent" ? schedule.target.agentId : initialAgentTarget?.agentId;
    if (!agentId) {
      return null;
    }
    const agent = agents.find(
      (entry) => entry.serverId === (state.selectedServerId ?? serverId) && entry.id === agentId,
    );
    if (!agent) {
      return t("schedules.agentUnavailable");
    }
    return agent.title?.trim() || t("schedules.untitledAgent");
  }, [agents, initialAgentTarget, schedule, serverId, state.selectedServerId, t]);

  const persistPreferences = useCallback(async () => {
    const provider = state.selectedProvider;
    if (!provider) {
      return;
    }
    await updatePreferences((current) =>
      updateSelectionPreferences({
        preferences: current,
        provider,
        model: state.selectedModel,
        mode: state.selectedMode,
        thinkingOptionId: state.selectedThinkingOptionId,
        isolation: state.isolation,
      }),
    );
  }, [
    state.isolation,
    state.selectedMode,
    state.selectedModel,
    state.selectedProvider,
    state.selectedThinkingOptionId,
    updatePreferences,
  ]);

  const validateSelectedAgentTarget = useCallback(async () => {
    if (initialAgentTarget && state.selectedAgentId === initialAgentTarget.agentId) {
      if (state.selectedServerId !== initialAgentTarget.serverId)
        throw new Error("BOT_SCHEDULE_TARGET_CHANGED");
      const runtime = getHostRuntimeStore();
      const client = runtime.getClient(initialAgentTarget.serverId);
      if (!client || !isHostRuntimeConnected(runtime.getSnapshot(initialAgentTarget.serverId)))
        throw new Error("BOT_SCHEDULE_HOST_UNAVAILABLE");
      await validateInitialAgentTarget?.();
      if (model.getState() !== state) throw new Error("BOT_SCHEDULE_DRAFT_CHANGED");
      const resolved = await client.fetchAgent({
        agentId: initialAgentTarget.agentId,
        timeout: 10000,
      });
      if (
        !resolved ||
        resolved.agent.workspaceId !== initialAgentTarget.workspaceId ||
        resolved.agent.archivedAt ||
        runtime.getClient(initialAgentTarget.serverId) !== client ||
        !isHostRuntimeConnected(runtime.getSnapshot(initialAgentTarget.serverId))
      )
        throw new Error("BOT_SCHEDULE_TARGET_CHANGED");
      await validateInitialAgentTarget?.();
    }
  }, [initialAgentTarget, state, model, validateInitialAgentTarget]);

  const submitAgentTarget = useCallback(async (): Promise<boolean> => {
    const promptEdited = state.promptChanged;
    const nextName = state.name.trim() || null;
    const nameEdited =
      mode === "edit" && schedule ? nextName !== (schedule.name?.trim() || null) : false;
    const runOnEdited =
      mode === "edit" && schedule ? (schedule.runOn?.type ?? "local") !== state.runOn.type : false;
    if (!state.submitCadence && !promptEdited && !nameEdited && !runOnEdited) {
      return false;
    }
    if (mode === "edit" && schedule) {
      await updateSchedule({
        id: schedule.id,
        ...(nameEdited ? { name: nextName } : {}),
        ...(state.submitCadence ? { cadence: state.submitCadence } : {}),
        ...(promptEdited ? buildSchedulePromptSubmission(state) : {}),
        ...(runOnEdited ? { runOn: state.runOn } : {}),
        ...buildScheduleContextFromUpdate(state, schedule.contextFrom),
      });
      return true;
    }
    const target = buildCreateScheduleAgentTarget(state);
    if (!target) {
      return false;
    }
    const maxRuns = resolveScheduleMaxRuns(state.maxRuns);
    if (initialAgentTarget && state.selectedAgentId === initialAgentTarget.agentId)
      await validateSelectedAgentTarget();
    if (initialAgentTarget && model.getState() !== state)
      throw new Error("BOT_SCHEDULE_DRAFT_CHANGED");
    try {
      await createSchedule({
        ...buildSchedulePromptSubmission(state),
        name: state.name.trim() || undefined,
        cadence: requireCronCadence(state.submitCadence),
        target,
        ...(state.runOn.type === "cloud" ? { runOn: state.runOn } : {}),
        ...buildScheduleContextFromSubmission(state, undefined),
        ...(maxRuns != null ? { maxRuns } : {}),
      });
    } catch (error) {
      // This form cannot distinguish a lost reply from a committed schedule.
      // Keep its draft visible and require inspection through the schedule owner.
      if (initialAgentTarget) setUncertainCreation(true);
      throw error;
    }
    return true;
  }, [
    createSchedule,
    mode,
    schedule,
    state,
    updateSchedule,
    initialAgentTarget,
    validateSelectedAgentTarget,
    model,
  ]);

  const submitNewAgent = useCallback(async (): Promise<boolean> => {
    const selection = resolveScheduleNewAgentSelection(state);
    if (!selection) {
      return false;
    }

    await persistPreferences();
    const maxRuns = resolveScheduleMaxRuns(state.maxRuns);
    if (mode === "edit" && schedule) {
      const newAgentConfig = buildUpdateScheduleNewAgentConfig(state);
      if (!newAgentConfig) {
        return false;
      }
      const runOnEdited = (schedule.runOn?.type ?? "local") !== state.runOn.type;
      await updateSchedule({
        id: schedule.id,
        name: state.name.trim() || null,
        ...buildSchedulePromptSubmission(state),
        ...(state.submitCadence ? { cadence: state.submitCadence } : {}),
        newAgentConfig,
        ...(runOnEdited ? { runOn: state.runOn } : {}),
        ...buildScheduleContextFromUpdate(state, schedule.contextFrom),
        maxRuns,
      });
      return true;
    }

    const target = buildCreateScheduleNewAgentTarget({
      state,
      title: state.name.trim() || undefined,
    });
    if (!target) {
      return false;
    }
    await createSchedule({
      ...buildSchedulePromptSubmission(state),
      name: state.name.trim() || undefined,
      cadence: requireCronCadence(state.submitCadence),
      target,
      ...(state.runOn.type === "cloud" ? { runOn: state.runOn } : {}),
      ...buildScheduleContextFromSubmission(state, undefined),
      ...(maxRuns != null ? { maxRuns } : {}),
    });
    return true;
  }, [createSchedule, mode, persistPreferences, schedule, state, updateSchedule]);

  const handleSubmit = useCallback(async () => {
    if (!canSubmit || submitPending.current) {
      return;
    }
    submitPending.current = true;
    setCheckingTarget(true);
    model.setSubmitError(null);
    try {
      const submitted =
        state.targetKind === "agent" ? await submitAgentTarget() : await submitNewAgent();
      if (submitted) {
        onClose();
      }
    } catch (error) {
      model.setSubmitError(toErrorMessage(error));
    } finally {
      submitPending.current = false;
      setCheckingTarget(false);
    }
  }, [canSubmit, model, onClose, state.targetKind, submitAgentTarget, submitNewAgent]);

  const handleSubmitPress = useCallback(() => {
    void handleSubmit();
  }, [handleSubmit]);

  const header = useMemo<SheetHeader>(() => {
    let title = t("schedules.new");
    if (mode === "edit") {
      title =
        schedule?.target.type === "agent" ? t("schedules.editHeartbeat") : t("schedules.edit");
    }
    return {
      title,
      subtitle: <Text style={styles.headerSubtitle}>Run an agent on a repeating schedule.</Text>,
    };
  }, [mode, schedule?.target.type, t]);

  const blocker = scheduleFormBlocker(state);
  const footerNote =
    (uncertainCreation
      ? "The schedule result is uncertain. Open Scheduled & activity before creating another schedule. (BOT_SCHEDULE_OUTCOME_UNKNOWN)"
      : null) ??
    timeError ??
    cadenceError ??
    (blocker ? t(`scheduleForm.${blocker}`) : t("scheduleForm.availability"));
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <View style={styles.footerNote}>
          <Monitor size={14} color={styles.footerNoteIcon.color} />
          <Text style={styles.footerNoteText}>{footerNote}</Text>
        </View>
        <View style={styles.footerActions}>
          <Button variant="secondary" onPress={onClose} disabled={isSubmitting}>
            {t("common.actions.cancel")}
          </Button>
          <Button
            variant="default"
            onPress={handleSubmitPress}
            disabled={!canSubmit}
            loading={isSubmitting}
            testID="schedule-form-submit"
          >
            {mode === "edit" ? t("schedules.save") : t("schedules.create")}
          </Button>
        </View>
      </View>
    ),
    [canSubmit, footerNote, handleSubmitPress, isSubmitting, mode, onClose, t],
  );

  return (
    <AdaptiveModalSheet
      header={header}
      visible={visible}
      onClose={onClose}
      onDismiss={onDismiss}
      footer={footer}
      testID="schedule-form-sheet"
    >
      <ScheduleFormFields
        model={model}
        state={state}
        providerSnapshot={providerSnapshot}
        agentTargetLabel={agentTargetLabel}
        controlSize={controlSize}
        cadenceError={cadenceError}
        onTimeErrorChange={setTimeError}
        mutationServerId={mutationServerId}
        scheduleId={schedule?.id ?? null}
        allowBotRunOn={allowBotRunOn === true}
      />
    </AdaptiveModalSheet>
  );
}

interface ScheduleFormFieldsProps {
  model: ScheduleFormModel;
  state: ScheduleFormState;
  providerSnapshot: ReturnType<typeof useScheduleFormProviderSnapshot>;
  agentTargetLabel: string | null;
  controlSize: ControlSize;
  cadenceError: string | null;
  onTimeErrorChange: (error: string | null) => void;
  mutationServerId: string;
  allowBotRunOn: boolean;
  scheduleId: string | null;
}

function ScheduleFormFields(props: ScheduleFormFieldsProps): ReactElement {
  // A create can target an existing agent too; only editing that target is the
  // heartbeat form with cadence and task intent.
  if (props.state.targetKind === "agent" && props.state.mode === "edit") {
    return <HeartbeatFormFields {...props} />;
  }
  return <NewAgentFormFields {...props} />;
}

function HeartbeatFormFields({
  model,
  state,
  agentTargetLabel,
  controlSize,
  cadenceError,
  onTimeErrorChange,
  allowBotRunOn,
}: ScheduleFormFieldsProps): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      <ScheduleAgentTargetField label={agentTargetLabel} size={controlSize} />
      <Field label={t("schedules.prompt")}>
        <FormTextInput
          size={controlSize}
          testID="schedule-prompt-input"
          accessibilityLabel={t("schedules.prompt")}
          initialValue={state.prompt}
          onChangeText={model.setPrompt}
          placeholder={t("schedules.promptHint")}
          style={styles.multilineInput}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
        />
      </Field>
      <CadenceEditor
        value={state.cadence}
        onChange={model.setCadence}
        error={cadenceError ?? undefined}
        onTimeErrorChange={onTimeErrorChange}
        size={controlSize}
      />
      {allowBotRunOn ? <ScheduleRunOnField model={model} state={state} size={controlSize} /> : null}
      {state.submitError ? <Text style={styles.submitError}>{state.submitError}</Text> : null}
    </>
  );
}

function NewAgentFormFields({
  model,
  state,
  providerSnapshot,
  controlSize,
  cadenceError,
  onTimeErrorChange,
  mutationServerId,
  allowBotRunOn,
  scheduleId,
}: ScheduleFormFieldsProps): ReactElement {
  const { t } = useTranslation();
  // Both optional groups start collapsed; the fields keep their model state and testIDs, so
  // validation still surfaces when the person submits.
  const [agentWorkspaceOpen, setAgentWorkspaceOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const toggleAgentWorkspace = useCallback(() => {
    setAgentWorkspaceOpen((value) => !value);
  }, []);
  const toggleAdvanced = useCallback(() => {
    setAdvancedOpen((value) => !value);
  }, []);
  const cadence = useCadenceController({
    value: state.cadence,
    onChange: model.setCadence,
    error: cadenceError ?? undefined,
    onTimeErrorChange,
    size: controlSize,
  });

  // Agent profiles are the host's named provider/model/mode bundles; applying one
  // here behaves like the agent-creation draft form, not a running agent.
  const applyAgentProfile = useCallback(
    (profile: MaterializedAgentProfile) => {
      model.applyAgentProfile(profile);
    },
    [model],
  );
  const profileTarget = useMemo<AgentProfileApplyTarget>(
    () => ({ kind: "draft", controls: { applyProfile: applyAgentProfile } }),
    [applyAgentProfile],
  );
  const profileProviders = useMemo(
    () => state.modelSelectorProviders.map((provider) => provider.id),
    [state.modelSelectorProviders],
  );
  const profiles = useAgentProfilePicker({
    serverId: mutationServerId,
    availableProviders: profileProviders,
    target: profileTarget,
  });

  const modelMissing =
    state.disclosure.showModelField &&
    Boolean(state.workingDir.trim()) &&
    !state.selectedModel &&
    !providerSnapshot.isLoading &&
    !providerSnapshot.isFetching;
  const agentWorkspaceSubtitle = useMemo(() => {
    if (state.targetKind !== "agent") {
      return "New conversation each run";
    }
    const agent = state.agentOptions.find((entry) => entry.id === state.selectedAgentId);
    return agent ? `Runs in ${agent.label}` : "Choose an existing conversation";
  }, [state.agentOptions, state.selectedAgentId, state.targetKind]);

  return (
    <>
      <ScheduleTargetFields
        section="project"
        model={model}
        state={state}
        providerSnapshot={providerSnapshot}
        agentTargetLabel={null}
        controlSize={controlSize}
        mutationServerId={mutationServerId}
      />

      <Field label={t("schedules.prompt")}>
        <FormTextInput
          size={controlSize}
          testID="schedule-prompt-input"
          accessibilityLabel={t("schedules.prompt")}
          initialValue={state.prompt}
          onChangeText={model.setPrompt}
          placeholder={t("schedules.promptHint")}
          style={styles.multilineInput}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
        />
      </Field>

      <CadenceFields controller={cadence} size={controlSize} />

      {allowBotRunOn ? <ScheduleRunOnField model={model} state={state} size={controlSize} /> : null}

      <ScheduleDisclosure
        icon={Settings}
        title="Workspace & agent"
        subtitle={agentWorkspaceSubtitle}
        open={agentWorkspaceOpen}
        onToggle={toggleAgentWorkspace}
        testID="schedule-agent-workspace-toggle"
      >
        <ScheduleTargetFields
          section="advanced"
          model={model}
          state={state}
          providerSnapshot={providerSnapshot}
          agentTargetLabel={null}
          controlSize={controlSize}
          mutationServerId={mutationServerId}
          profiles={profiles}
        />
      </ScheduleDisclosure>

      {!agentWorkspaceOpen && modelMissing ? (
        <Text style={styles.advancedHint}>Open Workspace & agent to choose a model.</Text>
      ) : null}

      <ScheduleDisclosure
        icon={SlidersHorizontal}
        title="Advanced"
        subtitle="Custom cron, run limit, optional name."
        open={advancedOpen}
        onToggle={toggleAdvanced}
        testID="schedule-advanced-toggle"
      >
        <Field label={t("schedules.name")}>
          <FormTextInput
            size={controlSize}
            testID="schedule-name-input"
            accessibilityLabel={t("schedules.nameLabel")}
            initialValue={state.name}
            onChangeText={model.setName}
            placeholder={t("schedules.optional")}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </Field>

        <Field label={t("schedules.maxRuns")}>
          <FormTextInput
            size={controlSize}
            testID="schedule-max-runs-input"
            accessibilityLabel={t("schedules.maxRuns")}
            initialValue={state.maxRuns}
            onChangeText={model.setMaxRuns}
            placeholder={t("schedules.unlimited")}
            keyboardType="number-pad"
          />
        </Field>

        <ScheduleContextFromField
          serverId={state.selectedServerId}
          scheduleId={scheduleId}
          value={state.contextFrom}
          onChange={model.setContextFrom}
          size={controlSize}
        />

        <CadenceCronEditor controller={cadence} size={controlSize} />
      </ScheduleDisclosure>

      {state.submitError ? <Text style={styles.submitError}>{state.submitError}</Text> : null}
    </>
  );
}

function ScheduleDisclosure({
  icon: Icon,
  title,
  subtitle,
  open,
  onToggle,
  testID,
  children,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  open: boolean;
  onToggle: () => void;
  testID: string;
  children: ReactNode;
}): ReactElement {
  const Chevron = open ? ChevronUp : ChevronDown;
  const accessibilityState = useMemo(() => ({ expanded: open }), [open]);
  return (
    <View style={styles.disclosure}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={accessibilityState}
        onPress={onToggle}
        testID={testID}
        style={styles.disclosureHeader}
      >
        <View style={styles.disclosureLeading}>
          <Icon size={16} color={styles.disclosureIcon.color} />
        </View>
        <View style={styles.disclosureText}>
          <Text style={styles.disclosureTitle}>{title}</Text>
          <Text style={styles.disclosureSubtitle}>{subtitle}</Text>
        </View>
        <Chevron size={16} color={styles.disclosureIcon.color} />
      </Pressable>
      {open ? <View style={styles.disclosureBody}>{children}</View> : null}
    </View>
  );
}

interface ScheduleTargetFieldsProps {
  /** Which group to render: the project/task lead or the advanced agent settings. */
  section: "project" | "advanced";
  model: ScheduleFormModel;
  state: ScheduleFormState;
  providerSnapshot: ReturnType<typeof useScheduleFormProviderSnapshot>;
  agentTargetLabel: string | null;
  controlSize: ControlSize;
  mutationServerId: string;
  /** Agent profiles the host offers for the selected providers. */
  profiles?: AgentProfilePicker | null;
}

function providerModeHint(state: ScheduleFormState): string | undefined {
  if (!state.workingDir.trim()) return "Choose a project to load its provider modes.";
  if (state.modeOptions.length === 0) return "Choose an agent model to load its provider modes.";
  return undefined;
}

function ScheduleTargetFields({
  section,
  model,
  state,
  providerSnapshot,
  agentTargetLabel,
  controlSize,
  mutationServerId,
  profiles = null,
}: ScheduleTargetFieldsProps): ReactElement {
  const { t } = useTranslation();
  const hostOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      state.hosts.map((host) => ({
        id: host.serverId,
        value: host.serverId,
        label: host.label,
        testID: buildScheduleHostOptionTestId(host.serverId),
      })),
    [state.hosts],
  );
  const selectedHost = state.hosts.find((host) => host.serverId === state.selectedServerId) ?? null;
  const selectedHostDisplay = useMemo<SelectFieldDisplay | null>(() => {
    if (selectedHost) {
      return { label: selectedHost.label };
    }
    if (state.selectedServerId) {
      return { label: state.selectedServerId };
    }
    return null;
  }, [selectedHost, state.selectedServerId]);
  // The Project trigger names both the project and the host it targets, matching the concept.
  // The Host field above still owns the authoritative selection whenever it is shown.
  const combinedProjectDisplay = useMemo<SelectFieldDisplay | null>(() => {
    const project = state.projectDisplay;
    if (!project) {
      return null;
    }
    return selectedHost ? { label: `${project.label} · ${selectedHost.label}` } : project;
  }, [selectedHost, state.projectDisplay]);
  const projectTriggerLeading = useMemo(
    () => (
      <View style={styles.optionIconBox}>
        <Folder size={16} color={styles.providerIcon.color} />
      </View>
    ),
    [],
  );
  const projectOptions = state.projectOptions;
  const workspaceOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      state.workspaceOptions.map((workspace) => ({
        id: workspace.id,
        value: workspace.value,
        label: workspace.label,
        testID: workspace.testID,
      })),
    [state.workspaceOptions],
  );
  const modeOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      state.modeOptions.map((option) => ({
        id: option.id,
        value: option.id,
        label: option.label,
        testID: `schedule-provider-mode-${option.id}`,
      })),
    [state.modeOptions],
  );
  const thinkingOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      state.availableThinkingOptions.map((option) => ({
        id: option.id,
        value: option.id,
        label: formatThinkingOptionLabel(option),
        testID: buildThinkingOptionTestId(option.id),
      })),
    [state.availableThinkingOptions],
  );
  const handleSelectHost = useCallback(
    (nextServerId: string) => {
      model.setHost(nextServerId);
    },
    [model],
  );
  const handleSelectProject = useCallback(
    (optionId: string, display: ScheduleFormDisplay) => {
      model.setProject(optionId, display);
    },
    [model],
  );
  const handleSelectWorkspace = useCallback(
    (workspaceId: string) => {
      model.setWorkspace(workspaceId);
    },
    [model],
  );
  const handleSelectModel = useCallback(
    (provider: AgentProvider, modelId: string) => {
      model.setModel(provider, modelId);
    },
    [model],
  );
  const handleSelectMode = useCallback(
    (modeId: string) => {
      model.setSessionMode(modeId);
    },
    [model],
  );
  const handleSelectThinking = useCallback(
    (thinkingOptionId: string) => {
      model.setThinking(thinkingOptionId);
    },
    [model],
  );
  const handleModelOpen = useCallback(() => {
    providerSnapshot.refetchIfStale(state.selectedProvider);
  }, [providerSnapshot, state.selectedProvider]);
  const handleRetryProvider = useCallback(
    (provider: AgentProvider) => {
      void providerSnapshot.refresh([provider]);
    },
    [providerSnapshot],
  );
  const renderHostOption = useCallback(
    (input: SelectFieldRenderOptionInput<string>) => <HostOptionItem {...input} />,
    [],
  );
  const renderProjectOption = useCallback(
    (input: SelectFieldRenderOptionInput<string>) => <ProjectOptionItem {...input} />,
    [],
  );
  const workspaceTriggerLeading = useMemo(
    () => (
      <View style={styles.optionIconBox}>
        <GitBranch size={16} color={styles.providerIcon.color} />
      </View>
    ),
    [],
  );
  const renderWorkspaceOption = useCallback(
    (input: SelectFieldRenderOptionInput<string>) => <WorkspaceOptionItem {...input} />,
    [],
  );
  const renderThinkingOption = useCallback(
    (input: SelectFieldRenderOptionInput<string>) => <ThinkingOptionItem {...input} />,
    [],
  );
  const hostTriggerLeading = useMemo(
    () =>
      state.selectedServerId ? (
        <HostStatusIcon serverId={state.selectedServerId} size="md" backdrop="surface2" />
      ) : null,
    [state.selectedServerId],
  );
  const modelTriggerLeading = useMemo(
    () => <ProviderGlyph provider={state.selectedProvider} serverId={state.selectedServerId} />,
    [state.selectedProvider, state.selectedServerId],
  );
  const renderModelTrigger = useCallback(
    ({
      selectedModelLabel,
      disabled,
      isOpen,
      hovered,
      pressed,
    }: {
      selectedModelLabel: string;
      onPress: () => void;
      disabled: boolean;
      isOpen: boolean;
      hovered: boolean;
      pressed: boolean;
    }): ReactNode => {
      const displayLabel = state.selectedModelDisplay?.label ?? selectedModelLabel;
      return (
        <SelectFieldTrigger
          label={displayLabel}
          isPlaceholder={!state.selectedModel}
          placeholder={displayLabel}
          leading={modelTriggerLeading}
          disabled={disabled}
          active={hovered || pressed || isOpen}
          size={controlSize}
          testID="schedule-model-trigger"
        />
      );
    },
    [controlSize, modelTriggerLeading, state.selectedModel, state.selectedModelDisplay],
  );

  if (isEditingExistingAgentTarget(state)) {
    return <ScheduleAgentTargetField label={agentTargetLabel} size={controlSize} />;
  }

  const renderProjectFields = () => (
    <>
      {state.mode === "edit" || state.hosts.length > 1 ? (
        <SelectField
          label={t("newWorkspace.fields.host")}
          value={state.selectedServerId}
          selectedDisplay={selectedHostDisplay}
          options={hostOptions}
          onChange={handleSelectHost}
          placeholder={t("schedules.selectHost")}
          emptyText={t("schedules.noHosts")}
          disabled={state.mode === "edit"}
          searchable={false}
          title={t("newWorkspace.fields.host")}
          size={controlSize}
          triggerLeading={hostTriggerLeading}
          triggerTestID="schedule-host-trigger"
          renderOption={renderHostOption}
        />
      ) : null}

      {state.disclosure.showProjectField ? (
        <SelectField
          label={t("newWorkspace.fields.project")}
          value={state.selectedProjectOptionId || null}
          selectedDisplay={combinedProjectDisplay}
          options={projectOptions}
          onChange={handleSelectProject}
          placeholder={t("schedules.selectProject")}
          emptyText={t("schedules.noProjects")}
          disabled={!state.selectedServerId}
          hint={!state.selectedServerId ? t("schedules.hostFirst") : undefined}
          searchable
          searchPlaceholder={t("schedules.searchProjects")}
          title={t("schedules.selectProject")}
          size={controlSize}
          triggerTestID="schedule-project-trigger"
          triggerLeading={projectTriggerLeading}
          renderOption={renderProjectOption}
        />
      ) : null}
    </>
  );
  if (section === "project") return renderProjectFields();

  return (
    <>
      <ScheduleAgentTargetSelect model={model} state={state} size={controlSize} />

      {state.disclosure.showWorkspaceField ? (
        <SelectField
          label="Workspace"
          value={state.selectedWorkspaceId || null}
          selectedDisplay={state.selectedWorkspaceDisplay}
          options={workspaceOptions}
          onChange={handleSelectWorkspace}
          placeholder="Select workspace"
          emptyText="No workspaces found"
          searchable={workspaceOptions.length > 6}
          searchPlaceholder="Search workspaces..."
          title="Select workspace"
          size={controlSize}
          triggerTestID="schedule-workspace-trigger"
          triggerLeading={workspaceTriggerLeading}
          renderOption={renderWorkspaceOption}
        />
      ) : null}

      {state.disclosure.showModelField ? (
        <Field
          label="Agent model"
          hint={!state.workingDir.trim() ? "Choose a project to load its agent models." : undefined}
        >
          <CombinedModelSelector
            providers={state.modelSelectorProviders}
            selectedProvider={state.selectedProvider ?? ""}
            selectedModel={state.selectedModel}
            onSelect={handleSelectModel}
            isLoading={providerSnapshot.isLoading || providerSnapshot.isFetching}
            profiles={profiles}
            onApplyProfile={profiles?.applyProfile}
            renderTrigger={renderModelTrigger}
            triggerFill
            serverId={mutationServerId}
            disabled={!state.selectedServerId || !state.workingDir.trim()}
            onOpen={handleModelOpen}
            onRetryProvider={handleRetryProvider}
            isRetryingProvider={providerSnapshot.isRefreshing}
          />
        </Field>
      ) : null}

      {state.disclosure.showThinkingField ? (
        <SelectField
          label={t("schedules.thinking")}
          value={state.selectedThinkingOptionId || null}
          selectedDisplay={state.selectedThinkingDisplay}
          options={thinkingOptions}
          onChange={handleSelectThinking}
          placeholder={t("schedules.selectThinking")}
          emptyText={t("schedules.noThinking")}
          searchable={thinkingOptions.length > 6}
          title={t("schedules.selectThinking")}
          size={controlSize}
          triggerTestID="schedule-thinking-trigger"
          renderOption={renderThinkingOption}
        />
      ) : null}

      {state.disclosure.showModeField ? (
        <SelectField
          label="Provider mode"
          value={state.selectedMode || null}
          selectedDisplay={state.selectedMode ? state.selectedModeDisplay : null}
          options={modeOptions}
          onChange={handleSelectMode}
          placeholder={t("schedules.defaultMode")}
          emptyText={t("schedules.noModeOptions")}
          disabled={modeOptions.length === 0}
          hint={providerModeHint(state)}
          searchable={modeOptions.length > 6}
          title="Select provider mode"
          size={controlSize}
          triggerTestID="schedule-mode-trigger"
        />
      ) : null}

      {state.disclosure.showIsolationField ? (
        <ScheduleIsolationField model={model} state={state} size={controlSize} />
      ) : null}

      {state.disclosure.showArchiveOnFinishField ? (
        <Field label={t("schedules.archive")}>
          <Switch
            value={state.archiveOnFinish}
            onValueChange={model.setArchiveOnFinish}
            accessibilityLabel={t("schedules.archive")}
            testID="schedule-archive-on-finish-switch"
          />
        </Field>
      ) : null}
    </>
  );
}

/**
 * The create-only target choice: a fresh agent each run, or one of the selected
 * host's existing agents, whose conversation receives the prompt on every run.
 */
function ScheduleAgentTargetSelect({
  model,
  state,
  size,
}: {
  model: ScheduleFormModel;
  state: ScheduleFormState;
  size: ControlSize;
}): ReactElement | null {
  const selectedAgent = useMemo(
    () =>
      state.targetKind === "agent"
        ? (state.agentOptions.find((agent) => agent.id === state.selectedAgentId) ?? null)
        : null,
    [state.agentOptions, state.selectedAgentId, state.targetKind],
  );
  const options = useMemo<SelectFieldOption<string>[]>(
    () => [
      {
        id: NEW_AGENT_TARGET_OPTION_ID,
        value: NEW_AGENT_TARGET_OPTION_ID,
        label: "New conversation each run",
        testID: "schedule-agent-new-option",
      },
      ...state.agentOptions.map((agent) => ({
        id: agent.id,
        value: agent.id,
        label: agent.label,
        testID: buildAgentTargetOptionTestId(agent.id),
      })),
    ],
    [state.agentOptions],
  );
  const selectedDisplay = useMemo<SelectFieldDisplay>(
    () => ({ label: selectedAgent?.label ?? "New conversation each run" }),
    [selectedAgent],
  );
  const triggerLeading = useMemo(
    () =>
      selectedAgent ? (
        <ProviderGlyph provider={selectedAgent.provider} serverId={state.selectedServerId} />
      ) : (
        <View style={styles.optionIconBox}>
          <UserPlus size={16} color={styles.providerIcon.color} />
        </View>
      ),
    [selectedAgent, state.selectedServerId],
  );
  const handleSelect = useCallback(
    (value: string) => {
      if (value === NEW_AGENT_TARGET_OPTION_ID) {
        model.setAgentTarget({ kind: "new-agent" });
        return;
      }
      model.setAgentTarget({ kind: "agent", agentId: value });
    },
    [model],
  );
  const renderOption = useCallback(
    (input: SelectFieldRenderOptionInput<string>) => (
      <AgentTargetOptionItem
        {...input}
        agents={state.agentOptions}
        serverId={state.selectedServerId}
      />
    ),
    [state.agentOptions, state.selectedServerId],
  );

  if (!state.disclosure.showAgentTargetField) {
    return null;
  }

  return (
    <SelectField
      label="Conversation"
      value={state.targetKind === "agent" ? state.selectedAgentId : NEW_AGENT_TARGET_OPTION_ID}
      selectedDisplay={selectedDisplay}
      options={options}
      onChange={handleSelect}
      placeholder="Select conversation"
      emptyText="No conversations found"
      hint={
        state.targetKind === "agent"
          ? "Uses the selected conversation's current agent model and provider mode."
          : undefined
      }
      searchable={options.length > 6}
      searchPlaceholder="Search conversations..."
      title="Select conversation"
      size={size}
      triggerTestID="schedule-agent-trigger"
      triggerLeading={triggerLeading}
      renderOption={renderOption}
    />
  );
}

function ScheduleIsolationField({
  model,
  state,
  size,
}: {
  model: ScheduleFormModel;
  state: ScheduleFormState;
  size: ControlSize;
}): ReactElement {
  const { t } = useTranslation();
  const options = useMemo<SelectFieldOption<"local" | "worktree">[]>(
    () => [
      {
        id: "local",
        value: "local",
        label: t("newWorkspace.isolation.local"),
        testID: "schedule-isolation-local",
      },
      {
        id: "worktree",
        value: "worktree",
        label: t("newWorkspace.isolation.worktree"),
        testID: "schedule-isolation-worktree",
      },
    ],
    [t],
  );
  const selectedDisplay = useMemo<SelectFieldDisplay>(
    () => ({
      label:
        state.effectiveIsolation === "worktree"
          ? t("newWorkspace.isolation.worktree")
          : t("newWorkspace.isolation.local"),
    }),
    [state.effectiveIsolation, t],
  );
  const triggerLeading = useMemo(
    () => (
      <View style={styles.optionIconBox}>
        {state.effectiveIsolation === "worktree" ? (
          <GitBranch size={16} color={styles.providerIcon.color} />
        ) : (
          <Folder size={16} color={styles.providerIcon.color} />
        )}
      </View>
    ),
    [state.effectiveIsolation],
  );
  const handleSelectIsolation = useCallback(
    (value: "local" | "worktree") => {
      model.setIsolation(value);
    },
    [model],
  );
  const renderIsolationOption = useCallback(
    (input: SelectFieldRenderOptionInput<"local" | "worktree">) => (
      <IsolationOptionItem {...input} />
    ),
    [],
  );

  return (
    <SelectField
      label={t("newWorkspace.isolation.label")}
      value={state.effectiveIsolation}
      selectedDisplay={selectedDisplay}
      options={options}
      onChange={handleSelectIsolation}
      placeholder={t("schedules.selectIsolation")}
      emptyText={t("schedules.noIsolation")}
      searchable={false}
      title={t("newWorkspace.isolation.label")}
      size={size}
      testID="schedule-isolation"
      triggerTestID="schedule-isolation-trigger"
      triggerLeading={triggerLeading}
      renderOption={renderIsolationOption}
    />
  );
}

/**
 * COMPAT(botRunTarget): one scheduled Bot run happens on this computer or on the
 * account's Amble Cloud computer. Cloud placement starts the Cloud computer and
 * never silently falls back to a local run.
 */
function ScheduleRunOnField({
  model,
  state,
  size,
}: {
  model: ScheduleFormModel;
  state: ScheduleFormState;
  size: ControlSize;
}): ReactElement | null {
  const { t } = useTranslation();
  const supported =
    state.hosts.find((host) => host.serverId === state.selectedServerId)?.supportsBotRunTarget ===
    true;
  const options = useMemo<SelectFieldOption<"local" | "cloud">[]>(
    () => [
      {
        id: "local",
        value: "local",
        label: t("scheduleRunOn.thisComputer"),
        testID: "schedule-run-on-local",
      },
      {
        id: "cloud",
        value: "cloud",
        label: t("scheduleRunOn.cloud"),
        testID: "schedule-run-on-cloud",
      },
    ],
    [t],
  );
  const selectedDisplay = useMemo<SelectFieldDisplay>(
    () => ({
      label:
        state.runOn.type === "cloud" ? t("scheduleRunOn.cloud") : t("scheduleRunOn.thisComputer"),
    }),
    [state.runOn.type, t],
  );
  const handleSelect = useCallback(
    (value: "local" | "cloud") => {
      model.setRunOn({ type: value });
    },
    [model],
  );
  if (!supported) return null;
  return (
    <>
      <SelectField
        label={t("scheduleRunOn.runOn")}
        value={state.runOn.type}
        selectedDisplay={selectedDisplay}
        options={options}
        onChange={handleSelect}
        placeholder={t("scheduleRunOn.thisComputer")}
        emptyText={t("scheduleRunOn.none")}
        searchable={false}
        title={t("scheduleRunOn.runOn")}
        size={size}
        triggerTestID="schedule-run-on-trigger"
      />
      {state.runOn.type === "cloud" ? (
        <Text style={styles.advancedHint}>{t("scheduleRunOn.cloudHint")}</Text>
      ) : null}
    </>
  );
}

function ScheduleAgentTargetField({
  label,
  size,
}: {
  label: string | null;
  size: ControlSize;
}): ReactElement {
  const { t } = useTranslation();
  const fieldStyle = useMemo(
    () => [styles.readonlyField, size === "sm" ? styles.readonlyFieldSm : styles.readonlyFieldMd],
    [size],
  );
  const textStyle = useMemo(
    () => [styles.readonlyText, size === "sm" ? styles.readonlyTextSm : styles.readonlyTextMd],
    [size],
  );

  return (
    <Field label={t("schedules.target")}>
      <View style={fieldStyle} testID="schedule-agent-target">
        <Text style={textStyle} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Field>
  );
}

function IsolationOptionItem({
  option,
  selected,
  active,
  onPress,
}: SelectFieldRenderOptionInput<"local" | "worktree">): ReactElement {
  const leadingSlot = useMemo(
    () => (
      <View style={styles.optionIconBox}>
        {option.value === "worktree" ? (
          <GitBranch size={16} color={styles.providerIcon.color} />
        ) : (
          <Folder size={16} color={styles.providerIcon.color} />
        )}
      </View>
    ),
    [option.value],
  );

  return (
    <ComboboxItem
      testID={option.testID}
      label={option.label}
      selected={selected}
      active={active}
      onPress={onPress}
      leadingSlot={leadingSlot}
    />
  );
}

function HostOptionItem({
  option,
  selected,
  active,
  onPress,
}: SelectFieldRenderOptionInput<string>): ReactElement {
  const leadingSlot = useMemo(
    () => (
      <HostStatusIcon
        serverId={option.value}
        size="md"
        backdrop={active ? "surface1" : "surface0"}
      />
    ),
    [active, option.value],
  );

  return (
    <ComboboxItem
      testID={option.testID}
      label={option.label}
      selected={selected}
      active={active}
      onPress={onPress}
      leadingSlot={leadingSlot}
    />
  );
}

function AgentTargetOptionItem({
  option,
  selected,
  active,
  onPress,
  agents,
  serverId,
}: SelectFieldRenderOptionInput<string> & {
  agents: readonly ScheduleFormAgentOption[];
  serverId: string | null;
}): ReactElement {
  const agent =
    option.value === NEW_AGENT_TARGET_OPTION_ID
      ? null
      : (agents.find((entry) => entry.id === option.value) ?? null);
  const leadingSlot = useMemo(
    () => (
      <View style={styles.optionIconBox}>
        {agent ? (
          <ProviderGlyph provider={agent.provider} serverId={serverId} />
        ) : (
          <UserPlus size={16} color={styles.providerIcon.color} />
        )}
      </View>
    ),
    [agent, serverId],
  );

  return (
    <ComboboxItem
      testID={option.testID}
      label={option.label}
      selected={selected}
      active={active}
      onPress={onPress}
      leadingSlot={leadingSlot}
    />
  );
}

function ProjectOptionItem({
  option,
  selected,
  active,
  onPress,
}: SelectFieldRenderOptionInput<string>): ReactElement {
  const leadingSlot = useMemo(
    () => (
      <View style={styles.optionIconBox}>
        <Folder size={16} color={styles.providerIcon.color} />
      </View>
    ),
    [],
  );

  return (
    <ComboboxItem
      testID={option.testID}
      label={option.label}
      selected={selected}
      active={active}
      onPress={onPress}
      leadingSlot={leadingSlot}
    />
  );
}

function WorkspaceOptionItem({
  option,
  selected,
  active,
  onPress,
}: SelectFieldRenderOptionInput<string>): ReactElement {
  const leadingSlot = useMemo(
    () => (
      <View style={styles.optionIconBox}>
        <GitBranch size={16} color={styles.providerIcon.color} />
      </View>
    ),
    [],
  );

  return (
    <ComboboxItem
      testID={option.testID}
      label={option.label}
      selected={selected}
      active={active}
      onPress={onPress}
      leadingSlot={leadingSlot}
    />
  );
}

function ThinkingOptionItem({
  option,
  selected,
  active,
  onPress,
}: SelectFieldRenderOptionInput<string>): ReactElement {
  const leadingSlot = useMemo(
    () => (
      <View style={styles.optionIconBox}>
        <Brain size={16} color={styles.providerIcon.color} />
      </View>
    ),
    [],
  );

  return (
    <ComboboxItem
      testID={option.testID}
      label={option.label}
      selected={selected}
      active={active}
      onPress={onPress}
      leadingSlot={leadingSlot}
    />
  );
}

function ProviderGlyph({
  provider,
  serverId,
}: {
  provider: string | null;
  serverId: string | null;
}): ReactElement | null {
  const Icon = useProviderIcon(provider ?? "", serverId);
  if (!provider) {
    return null;
  }
  return <Icon size={16} color={styles.providerIcon.color} />;
}

const styles = StyleSheet.create((theme) => {
  const geometry = createControlGeometry(theme);

  return {
    multilineInput: {
      minHeight: 96,
    },
    readonlyField: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: theme.colors.surface2,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    readonlyFieldSm: {
      ...geometry.formTextInputSm,
    },
    readonlyFieldMd: {
      ...geometry.formTextInputMd,
    },
    readonlyText: {
      flex: 1,
      minWidth: 0,
      color: theme.colors.foreground,
    },
    readonlyTextSm: {
      fontSize: theme.fontSize.base,
    },
    readonlyTextMd: {
      fontSize: theme.fontSize.base,
    },
    optionIconBox: {
      width: 18,
      height: 18,
      alignItems: "center",
      justifyContent: "center",
    },
    footer: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: theme.spacing[3],
    },
    footerNote: {
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 1,
      minWidth: 0,
      gap: theme.spacing[2],
    },
    footerNoteIcon: {
      color: theme.colors.foregroundMuted,
    },
    footerNoteText: {
      flexShrink: 1,
      minWidth: 0,
      color: theme.colors.foregroundMuted,
      fontSize: theme.fontSize.sm,
    },
    footerActions: {
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 0,
      gap: theme.spacing[2],
    },
    headerSubtitle: {
      color: theme.colors.foregroundMuted,
      fontSize: theme.fontSize.base,
    },
    disclosure: {
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: theme.borderRadius.lg,
      overflow: "hidden",
    },
    disclosureHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing[3],
      paddingHorizontal: theme.spacing[4],
      paddingVertical: theme.spacing[3],
    },
    disclosureLeading: {
      width: 18,
      height: 18,
      alignItems: "center",
      justifyContent: "center",
    },
    disclosureText: {
      flex: 1,
      minWidth: 0,
      gap: theme.spacing[1],
    },
    disclosureTitle: {
      color: theme.colors.foreground,
      fontSize: theme.fontSize.base,
      fontWeight: theme.fontWeight.medium,
    },
    disclosureSubtitle: {
      color: theme.colors.foregroundMuted,
      fontSize: theme.fontSize.sm,
    },
    disclosureIcon: {
      color: theme.colors.foregroundMuted,
    },
    disclosureBody: {
      gap: theme.spacing[4],
      paddingHorizontal: theme.spacing[4],
      paddingBottom: theme.spacing[4],
    },
    advancedHint: {
      color: theme.colors.palette.amber[500],
      fontSize: theme.fontSize.sm,
    },
    submitError: {
      color: theme.colors.palette.red[300],
      fontSize: theme.fontSize.sm,
    },
    providerIcon: {
      color: theme.colors.foregroundMuted,
    },
  };
});
