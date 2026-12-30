import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  BotKnowledgePolicy,
  BotKnowledgeRequest,
  BotKnowledgeResult,
  BotKnowledgeSkill,
  BotLearningProposal,
  BotMemoryHistoryEntry,
  BotMemorySnapshot,
  BotResearchCapture,
  BotSpecialistMemory,
} from "@getpaseo/protocol/bot-knowledge";
import type { BotTeachDraft, BotTeachDraftSummary } from "@getpaseo/protocol/bot-live-browser";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import {
  ProjectMemoryPanel,
  type ProjectMemoryModel,
} from "@/features/knowledge-and-memory/project-memory";
import { openExternalUrl } from "@/utils/open-external-url";
import type { Dot, DotChat, DotsData } from "../model";
import {
  createBotsKnowledgeModel,
  researchCaptureMarkdown,
  reviewBotsProjectMemory,
  type BotsKnowledgeModel,
  type BotsKnowledgeModelState,
  type BotsKnowledgeTarget,
} from "./model";
import { exportBotsKnowledge } from "./export";
import { styles } from "./styles";
import { createBotsSkillSelection, botsSkillKey } from "./skill-selection";
import { BotsKnowledgeCleanup } from "./cleanup";
import { BotsLearningSetup, type BotsLearningPanelPorts } from "./learning";
import { prepareBotsResearchTask } from "./research-task";
import { botToolRef } from "../bot-tool-names";
import { HostSkillCompare } from "@/features/agent-learning/skill-compare";
import { botProposalSubject } from "./compare-subject";
import { BotsSkillPublication } from "./skill-publication";
import { BotsTeachSection } from "./teach";
import { SpaceAccessNotice } from "./space-access-notice";
import type { BotsSpaceAccessPorts } from "./space-access";
import { LearningStatusCard, type StartLearningResult } from "./learning-status-card";
import { curateMemories, MEMORY_VIEWS, type MemoryView } from "./curation";
import { MemoryConflict, MemoryConsent } from "./memory-notices";
import { useBotsKnowledgeText, type BotsKnowledgeText } from "./strings";
import { StatusBadge } from "@/components/ui/status-badge";

export interface BotsKnowledgePanelPorts {
  /** The name the person knows a computer by; absent or unknown reads as a saved computer. */
  computerName?(serverId: string): string | undefined;
  request(serverId: string, request: BotKnowledgeRequest): Promise<BotKnowledgeResult>;
  supports(serverId: string): boolean;
  /** COMPAT(botMemoryCuration): whether that computer can pin and archive memories. */
  curates?(serverId: string): boolean;
  createId(): string;
  confirm(input: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
  }): Promise<boolean>;
  /** Must append through the existing unsent composer and recheck the exact target. Never sends. */
  addContext?(target: BotsKnowledgeTarget, text: string): Promise<void>;
  /** Stages a task through the existing reviewed unsent composer. Execution stays with Amble agents. */
  prepareResearch?(target: BotsKnowledgeTarget, dot: Dot, task: string): Promise<void>;
  /** COMPAT(botTeachDrafts, ADR-0162): Owner-only recorded lessons. Absent on a host without the flag. */
  teachLessons?: {
    supported(serverId: string): boolean;
    list(target: BotsKnowledgeTarget): Promise<BotTeachDraftSummary[]>;
    get(target: BotsKnowledgeTarget, draftId: string): Promise<BotTeachDraft>;
    delete(target: BotsKnowledgeTarget, draftId: string): Promise<void>;
  };
  onPolicySaved?(target: BotsKnowledgeTarget, policy: BotKnowledgePolicy): void;
  /** Re-resolve current memory revision and this exact canonical target's approved project before staging. */
  reviewProjectMemory?(target: BotsKnowledgeTarget, memory: BotSpecialistMemory): Promise<void>;
  /**
   * Prepares a new, empty conversation for this Bot with learning on, through the existing start
   * composer. Never sends. Returns "policy-off" when the Bot's own learning permission is off.
   */
  startLearningConversation?(target: BotsKnowledgeTarget, dot: Dot): Promise<StartLearningResult>;
  /** Open the real reviewed project setup-import owner. This prepares a draft, not an applied-skill receipt. */
  prepareNewSkill?(target: BotsKnowledgeTarget, proposal: BotLearningProposal): Promise<void>;
  /** Legacy exact-scope callers only. A conversation picker must prefer reviewProjectMemory. */
  projectMemory?: ProjectMemoryModel;
  learning?: BotsLearningPanelPorts;
  /** Why a refused conversation has no access, and the Owner's way to give it. */
  spaceAccess?: BotsSpaceAccessPorts;
  renderResearch?(target: BotsKnowledgeTarget, active: boolean, onCaptured: () => void): ReactNode;
}
const disabledPolicy: BotKnowledgePolicy = {
  research: false,
  memory: false,
  learning: false,
  skillDelivery: false,
};
const expandedState = { expanded: true };
const collapsedState = { expanded: false };
const hiddenStyle = { display: "none" as const };
const rejectedCodes = new Set([
  "BOT_KNOWLEDGE_INVALID",
  "BOT_KNOWLEDGE_DENIED",
  "BOT_KNOWLEDGE_CONFLICT",
  "BOT_KNOWLEDGE_NOT_ENROLLED",
  "BOT_KNOWLEDGE_REVIEW_CHANGED",
  "BOT_KNOWLEDGE_LIMIT",
  "BOT_KNOWLEDGE_RETIRED",
]);
/** Equal source entries retain separate identity without tying keys to list positions. */
function keyedRecords<T>(items: readonly T[]) {
  const occurrences = new Map<string, number>();
  return items.map((item) => {
    const value = JSON.stringify(item);
    const occurrence = occurrences.get(value) ?? 0;
    occurrences.set(value, occurrence + 1);
    return { key: `${value}:${occurrence}`, item };
  });
}

/** Explicit host selection and canonical conversation identity precede all data loading. */
type PanelView = "records" | "skills";

export function BotsKnowledgePanel({
  data,
  chat,
  dot,
  ports,
  active = true,
  initialTab = "research",
  onAccessChanged,
  view,
}: {
  /** One Bot sheet each: its records, or what its Skills list does not hold. All when absent. */
  view?: PanelView;
  data: DotsData;
  chat: DotChat | null;
  dot: Dot | null;
  ports: BotsKnowledgePanelPorts;
  active?: boolean;
  initialTab?: "research" | "memories" | "learning";
  /** The Owner gave a conversation access from here. */
  onAccessChanged?(): void;
}) {
  const { t } = useTranslation();
  const k = useBotsKnowledgeText();
  const [draftId, setDraftId] = useState(chat?.draftId ?? "");
  const chats = data.chats.filter(
    (entry) => entry.dotId === dot?.id && entry.serverId && entry.agentId && entry.workspaceId,
  );
  const selected = chats.find((entry) => entry.draftId === draftId);
  const dotId = dot?.id;
  const target = useMemo(
    () =>
      selected && dotId && selected.serverId && selected.agentId && selected.workspaceId
        ? {
            serverId: selected.serverId,
            workspaceId: selected.workspaceId,
            agentId: selected.agentId,
            draftId: selected.draftId,
            dotId,
          }
        : null,
    [selected, dotId],
  );
  const targetKey = target ? JSON.stringify(target) : "";
  const [retained, setRetained] = useState<Array<{ target: BotsKnowledgeTarget; dot: Dot }>>([]);
  useEffect(() => {
    if (target && dot)
      setRetained((current) =>
        current.some((entry) => JSON.stringify(entry.target) === targetKey)
          ? current
          : [...current, { target, dot }],
      );
  }, [targetKey, dot, target]);
  // Never evict a visited form or unknown request merely because the picker/connection changes.
  const instances =
    target && dot && !retained.some((entry) => JSON.stringify(entry.target) === targetKey)
      ? [...retained, { target, dot }]
      : retained;
  const selectedDisplay = useMemo(
    () => ({ label: selected?.title || t("Choose a conversation") }),
    [selected?.title, t],
  );
  return (
    <View style={styles.root}>
      <SelectField
        label={t("Bots conversation")}
        value={draftId}
        selectedDisplay={selectedDisplay}
        placeholder={t("Choose a conversation")}
        emptyText={t("No linked conversations")}
        options={chats.map((entry) => ({
          id: entry.draftId,
          value: entry.draftId,
          label: `${entry.title || t("Conversation")} · ${ports.computerName?.(entry.serverId ?? "") ?? k("computerSaved")}`,
        }))}
        onChange={setDraftId}
      />
      {(!target || !ports.supports(target.serverId)) && (
        <View style={styles.notice} accessibilityRole="alert">
          <Text style={styles.text}>
            {target
              ? t("Bots knowledge is unavailable on this computer")
              : t("No conversation selected")}
          </Text>
          <Text style={styles.muted}>
            {target
              ? t(
                  "Reconnect this computer with Bots knowledge support to review research and memories. (BOT_KNOWLEDGE_UNAVAILABLE)",
                )
              : t(
                  "Prepare and send an Amble conversation, then explicitly grant its Bots Space access before using research and memory.",
                )}
          </Text>
        </View>
      )}
      {instances.map((entry) => {
        const key = JSON.stringify(entry.target);
        const selectedInstance = key === targetKey;
        return (
          <View key={key} style={!selectedInstance ? hiddenStyle : undefined}>
            <KnowledgeContent
              target={entry.target}
              dot={data.dots.find((item) => item.id === entry.target.dotId) ?? entry.dot}
              data={data}
              ports={ports}
              supported={ports.supports(entry.target.serverId)}
              active={active && selectedInstance && ports.supports(entry.target.serverId)}
              initialTab={initialTab}
              onAccessChanged={onAccessChanged}
              view={view}
            />
          </View>
        );
      })}
    </View>
  );
}

function KnowledgeContent({
  target,
  dot,
  ports,
  active,
  supported,
  initialTab,
  data,
  onAccessChanged,
  view,
}: {
  view?: PanelView;
  onAccessChanged?(): void;
  data: DotsData;
  target: BotsKnowledgeTarget;
  dot: Dot;
  ports: BotsKnowledgePanelPorts;
  active: boolean;
  supported: boolean;
  initialTab: "research" | "memories" | "learning";
}) {
  const { t } = useTranslation();
  // What the person calls a conversation and a Bot, where a record only holds its id.
  const chatTitle = useCallback(
    (agentId: string) => data.chats.find((chat) => chat.agentId === agentId)?.title || undefined,
    [data.chats],
  );
  const botName = useCallback(
    (dotId: string) => data.dots.find((item) => item.id === dotId)?.name.trim() || undefined,
    [data.dots],
  );
  const latest = useRef(ports);
  latest.current = ports;
  const alive = useRef(true);
  const current = useRef(active);
  current.current = active;
  const [model] = useState(() =>
    createBotsKnowledgeModel(target, {
      request: (serverId, request) => latest.current.request(serverId, request),
      isCurrent: () => alive.current && current.current && latest.current.supports(target.serverId),
      curates: (serverId) => !!latest.current.curates?.(serverId),
    }),
  );
  useEffect(() => {
    alive.current = true;
    model.setActive(active);
    if (active) void model.refresh();
    return () => {
      alive.current = false;
      model.setActive(false);
    };
  }, [model, active]);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const [tab, setTab] = useState<"research" | "memories" | "learning">(initialTab);
  // A message belongs to the tab it was raised on, so one tab's failure never shows on another.
  const [feedback, setFeedback] = useState<{ tab: string; text: string } | null>(null);
  const shownTab = useRef(tab);
  shownTab.current = tab;
  const [accessTouched, setAccessTouched] = useState(false);
  const k = useBotsKnowledgeText();
  const binding = state.snapshot?.binding;
  const policy = binding?.policy ?? disabledPolicy;
  const disabled = !active || state.busy || !!state.pending;
  const changePolicy = useCallback(
    async (key: keyof BotKnowledgePolicy, value: boolean) => {
      const next = { ...policy, [key]: value };
      if (
        value &&
        !(await ports.confirm({
          title: t("Allow this Bots capability?"),
          message: t(
            "This grants the selected canonical conversation access to Bots-supplied records and tools on this computer. Existing Amble provider permissions remain separate. Learning uses review before saving; enabling it does not enroll an old conversation.",
          ),
          confirmLabel: t("Allow capability"),
        }))
      )
        return;
      setAccessTouched(true);
      const result = await model.execute({
        action: "bind_policy",
        agentId: target.agentId,
        expectedRevision: binding?.revision ?? 0,
        policy: next,
      });
      if (result?.type === "binding") latest.current.onPolicySaved?.(target, result.binding.policy);
    },
    [policy, ports, t, model, target, binding?.revision],
  );
  const startNew = ports.startLearningConversation;
  const startLearning = useMemo(
    () => (startNew ? () => startNew({ ...target }, dot) : undefined),
    [startNew, target, dot],
  );
  const enableMemory = useCallback(() => {
    void changePolicy("memory", true);
  }, [changePolicy]);
  const notify = useCallback((message: string) => {
    if (alive.current && current.current) setFeedback({ tab: shownTab.current, text: message });
  }, []);
  const notifyLearning = useCallback((message: string) => {
    if (alive.current && current.current) setFeedback({ tab: "learning", text: message });
  }, []);
  const refresh = useCallback(() => {
    void model.refresh();
  }, [model]);
  const accessGiven = useCallback(() => {
    refresh();
    onAccessChanged?.();
  }, [refresh, onAccessChanged]);
  const enabled = Object.values(policy).filter(Boolean).length;
  const allOff = !!state.snapshot && enabled === 0;
  // Nothing was read at all: the notice and the switches are all there is to show.
  const blocked = !state.snapshot && !!state.error && !state.pending;
  const tabOptions = useMemo(
    () => [
      { value: "research" as const, label: t("Research") },
      { value: "memories" as const, label: t("Memories") },
      ...(view ? [] : [{ value: "learning" as const, label: t("Learning") }]),
    ],
    [t, view],
  );
  const skillsOnly = view === "skills";
  const switches = (
    <AccessSwitches
      policy={policy}
      disabled={disabled || !state.snapshot}
      onChange={changePolicy}
    />
  );
  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <Text style={styles.headerText} numberOfLines={1}>
          {t("Computer")}: {ports.computerName?.(target.serverId) ?? k("computerSaved")}
        </Text>
        <Button
          size="sm"
          variant="ghost"
          leftIcon={RefreshCw}
          accessibilityLabel={t("Refresh records")}
          disabled={!active || state.busy}
          onPress={refresh}
        >
          {state.busy ? t("Working…") : undefined}
        </Button>
      </View>
      {blocked ? (
        <BlockedRecords
          error={state.error ?? ""}
          target={target}
          botName={dot.name.trim()}
          ports={ports}
          onAccessGiven={accessGiven}
        >
          {switches}
        </BlockedRecords>
      ) : (
        <PendingRequest state={state} model={model} ports={ports} active={active} notify={notify} />
      )}
      {supported && <LoadingNotice state={state} />}
      {allOff && (
        <View style={styles.accessNotice} testID="bot-knowledge-access">
          <View style={styles.noticeText}>
            <Text style={styles.text}>{k("accessOffTitle")}</Text>
            <Text style={styles.muted}>{k("accessOffHint")}</Text>
          </View>
          {switches}
        </View>
      )}
      {!!state.snapshot && !allOff && (
        <SettingsDisclosureRow
          title={t("Access & permissions")}
          description={t("{{count}} of 4 enabled", { count: enabled })}
          defaultOpen={accessTouched}
          testID="bot-knowledge-access"
        >
          <View style={styles.accessBody}>
            {switches}
            <Text style={styles.muted}>
              {t("Enrollment")}:{" "}
              {binding?.enrollment.enabled
                ? t(
                    "Enabled for this conversation; only explicitly submitted eligible captures can support proposals.",
                  )
                : t(
                    "Not enrolled. Learning preferences apply to new empty conversations; existing enrollment is unchanged.",
                  )}
            </Text>
          </View>
        </SettingsDisclosureRow>
      )}
      {/* Keep forms mounted across tabs and reads so nothing can discard a draft. */}
      <View style={state.snapshot ? styles.section : hiddenStyle}>
        {!skillsOnly && (
          <SegmentedControl wrap value={tab} onValueChange={setTab} options={tabOptions} />
        )}
        {feedback?.tab === tab && (
          <Text accessibilityLiveRegion="polite" style={styles.muted}>
            {feedback.text}
          </Text>
        )}
        <View style={tab !== "research" ? hiddenStyle : undefined}>
          <ResearchSection
            target={target}
            dot={dot}
            model={model}
            ports={ports}
            disabled={disabled}
            notify={notify}
          >
            {ports.renderResearch && (
              <DedicatedResearch
                hidden={!policy.research}
                render={ports.renderResearch}
                target={target}
                active={active}
                disabled={disabled}
                selected={tab === "research"}
                onCaptured={refresh}
              />
            )}
          </ResearchSection>
        </View>
        <View style={tab !== "memories" ? hiddenStyle : styles.section}>
          <MemoriesSection
            target={target}
            dot={dot}
            model={model}
            ports={ports}
            disabled={disabled}
            notify={notify}
            onTurnOnMemory={enableMemory}
            allOff={allOff}
          />
          {view === "records" && (
            <LearningSection
              show="memory"
              chatTitle={chatTitle}
              target={target}
              model={model}
              ports={ports}
              disabled={disabled || tab !== "memories"}
              notify={notify}
            />
          )}
        </View>
        <View style={tab !== "learning" ? hiddenStyle : styles.section}>
          <LearningStatusCard
            snapshot={state.snapshot}
            error={state.error}
            start={startLearning}
            notify={notify}
          />
          <TeachWorkflow
            target={target}
            model={model}
            ports={ports}
            disabled={disabled || tab !== "learning"}
            notify={notify}
          />
          <LearningSection
            show={skillsOnly ? "none" : undefined}
            chatTitle={chatTitle}
            target={target}
            model={model}
            ports={ports}
            disabled={disabled || tab !== "learning"}
            notify={notify}
          />
          {ports.learning && (
            <SettingsDisclosureRow
              title={t("Learning model and schedule")}
              testID="bot-learning-setup"
            >
              <View style={styles.accessBody}>
                <BotsLearningSetup
                  bare
                  hidePublished={skillsOnly}
                  target={target}
                  ports={ports.learning}
                  active={active && tab === "learning" && !disabled}
                  confirm={ports.confirm}
                  notify={notifyLearning}
                />
              </View>
            </SettingsDisclosureRow>
          )}
        </View>
        {!skillsOnly && (
          <BotsKnowledgeCleanup
            botName={botName}
            target={target}
            model={model}
            ports={ports}
            disabled={disabled}
            notify={notify}
          />
        )}
      </View>
    </View>
  );
}

/** Nothing could be read. A refusal for lack of a Space offers the way to give one. */
function BlockedRecords({
  error,
  target,
  botName,
  ports,
  onAccessGiven,
  children,
}: {
  error: string;
  target: BotsKnowledgeTarget;
  botName: string;
  ports: BotsKnowledgePanelPorts;
  onAccessGiven(): void;
  /** The switches, unusable until the records can be read. */
  children: ReactNode;
}) {
  const k = useBotsKnowledgeText();
  const notice = (
    <View style={styles.accessNotice} accessibilityRole="alert" testID="knowledge-state">
      <View style={styles.noticeText}>
        <Text style={styles.text}>{k(stateHeadline(error, false))}</Text>
        <Text style={styles.muted}>
          {k(stateNextStep(error, false))} ({error})
        </Text>
      </View>
      {children}
    </View>
  );
  if (error !== "BOT_KNOWLEDGE_DENIED" || !ports.spaceAccess) return notice;
  return (
    <SpaceAccessNotice
      target={target}
      botName={botName}
      access={ports.spaceAccess}
      confirm={ports.confirm}
      onGranted={onAccessGiven}
    >
      {notice}
    </SpaceAccessNotice>
  );
}

function AccessSwitches({
  policy,
  disabled,
  onChange,
}: {
  policy: BotKnowledgePolicy;
  disabled: boolean;
  onChange(key: keyof BotKnowledgePolicy, value: boolean): Promise<void>;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.section}>
      {(
        [
          ["research", t("Research records")],
          ["memory", t("Explicit specialist memories")],
          ["learning", t("Reviewed learning proposals")],
          ["skillDelivery", t("Apply approved skills")],
        ] as const
      ).map(([key, label]) => (
        <CapabilitySwitch
          key={key}
          capability={key}
          label={label}
          value={policy[key]}
          disabled={disabled}
          onChange={onChange}
        />
      ))}
    </View>
  );
}

function TeachWorkflow({ target, model, ports, disabled, notify }: SectionProps) {
  const { snapshot } = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const stage = ports.addContext;
  const addContext = useCallback(
    (text: string) => (stage ? stage({ ...target }, text) : Promise.resolve()),
    [stage, target],
  );
  const lessons = ports.teachLessons;
  const teach = useMemo(
    () =>
      lessons?.supported(target.serverId)
        ? {
            list: () => lessons.list(target),
            get: (draftId: string) => lessons.get(target, draftId),
            delete: (draftId: string) => lessons.delete(target, draftId),
          }
        : undefined,
    [lessons, target],
  );
  return (
    <BotsTeachSection
      dotId={target.dotId}
      snapshot={snapshot}
      addContext={stage ? addContext : undefined}
      teach={teach}
      disabled={disabled}
      notify={notify}
    />
  );
}

function ResearchWorkflowEntry({
  render,
  target,
  active,
  disabled,
  selected,
  onCaptured,
}: {
  render: BotsKnowledgePanelPorts["renderResearch"];
  target: BotsKnowledgeTarget;
  active: boolean;
  disabled: boolean;
  selected: boolean;
  onCaptured(): void;
}) {
  return render?.(target, active && selected && !disabled, onCaptured) ?? null;
}

interface SectionProps {
  target: BotsKnowledgeTarget;
  model: BotsKnowledgeModel;
  ports: BotsKnowledgePanelPorts;
  disabled: boolean;
  notify(message: string): void;
}
function CapabilitySwitch({
  capability,
  label,
  value,
  disabled,
  onChange,
}: {
  capability: keyof BotKnowledgePolicy;
  label: string;
  value: boolean;
  disabled: boolean;
  onChange(key: keyof BotKnowledgePolicy, value: boolean): Promise<void>;
}) {
  const change = useCallback(
    (next: boolean) => {
      void onChange(capability, next);
    },
    [capability, onChange],
  );
  return (
    <View style={styles.row}>
      <Switch value={value} disabled={disabled} accessibilityLabel={label} onValueChange={change} />
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}
function PendingRequest({
  state,
  model,
  ports,
  active,
  notify,
}: {
  state: BotsKnowledgeModelState;
  model: BotsKnowledgeModel;
  ports: BotsKnowledgePanelPorts;
  active: boolean;
  notify(message: string): void;
}) {
  const { t } = useTranslation();
  const retry = useCallback(() => {
    void model.retry();
  }, [model]);
  const exportRequest = useCallback(() => {
    void exportBotsKnowledge(
      "Bots exact pending request",
      JSON.stringify(state.pending, null, 2),
    ).catch(() => notify(t("Could not export pending request. (BOT_KNOWLEDGE_UNAVAILABLE)")));
  }, [state.pending, notify, t]);
  const dismiss = useCallback(async () => {
    if (
      state.error === "BOT_KNOWLEDGE_RETIRED" &&
      !(await ports.confirm({
        title: t("Dismiss retired request marker?"),
        message: t(
          "The original request may already have committed. Refresh its records and export the exact request before dismissing this pending marker. Its form draft is retained.",
        ),
        confirmLabel: t("Dismiss marker"),
      }))
    )
      return;
    model.acknowledgeRejected();
  }, [state.error, ports, model, t]);
  const k = useBotsKnowledgeText();
  if (!state.error && !state.pending) return null;
  // A memory conflict has its own notice in the Memories tab, with what changed and what is kept.
  if (isMemoryConflict(state)) return null;
  if (!state.pending && state.error)
    return (
      <View style={styles.notice} accessibilityRole="alert" testID="knowledge-state">
        <Text style={styles.text}>{k(stateHeadline(state.error, !!state.snapshot))}</Text>
        <Text style={styles.muted}>
          {k(stateNextStep(state.error, !!state.snapshot))} ({state.error})
        </Text>
      </View>
    );
  return (
    <View style={styles.section}>
      <Text accessibilityRole="alert" style={styles.error}>
        {t("This request needs review. Your draft is still here.")}{" "}
        {state.error ?? "BOT_KNOWLEDGE_RESULT_UNCERTAIN"}
      </Text>
      {state.pending && (
        <Button variant="outline" disabled={!active || state.busy} onPress={retry}>
          {t("Retry exact request")}
        </Button>
      )}
      {state.pending && (
        <Button variant="outline" onPress={exportRequest}>
          {t("Export exact request")}
        </Button>
      )}
      {state.error === "BOT_KNOWLEDGE_RETIRED" && (
        <Text style={styles.muted}>
          {t(
            "This exact request belongs to a retired generation. Refresh records to review its outcome before starting a replacement.",
          )}
        </Text>
      )}
      {state.pending && state.error && rejectedCodes.has(state.error) && (
        <Button variant="ghost" disabled={state.busy} onPress={dismiss}>
          {t("Keep draft and dismiss rejected request")}
        </Button>
      )}
    </View>
  );
}
function isMemoryConflict(state: BotsKnowledgeModelState) {
  return (
    state.error === "BOT_KNOWLEDGE_CONFLICT" &&
    !!state.pending &&
    (state.pending.action === "save_memory" || state.pending.action === "delete_memory")
  );
}
/** Plain headline for a failed read or write, saying whether older records are still shown. */
function stateHeadline(error: string, hasRecords: boolean) {
  if (error === "BOT_KNOWLEDGE_DENIED") return "stateDeniedHeadline" as const;
  if (error === "BOT_KNOWLEDGE_UNAVAILABLE")
    return hasRecords ? ("stateStaleHeadline" as const) : ("stateUnavailableHeadline" as const);
  return hasRecords ? ("stateStaleHeadline" as const) : ("stateFailedHeadline" as const);
}
function stateNextStep(error: string, hasRecords: boolean) {
  if (error === "BOT_KNOWLEDGE_DENIED") return "stateDeniedNext" as const;
  if (error === "BOT_KNOWLEDGE_UNAVAILABLE") return "stateUnavailableNext" as const;
  return hasRecords ? ("stateStaleNext" as const) : ("stateFailedNext" as const);
}
/** Shown while the first read is still running, so a tab never looks empty when it is only loading. */
function LoadingNotice({ state }: { state: BotsKnowledgeModelState }) {
  const k = useBotsKnowledgeText();
  if (state.snapshot || state.error) return null;
  return (
    <Text accessibilityLiveRegion="polite" style={styles.muted} testID="knowledge-loading">
      {k("stateLoading")}
    </Text>
  );
}
/** The separate research run, collapsed under the chat form that is the primary way. */
function DedicatedResearch({
  hidden,
  ...entry
}: Parameters<typeof ResearchWorkflowEntry>[0] & { hidden: boolean }) {
  const k = useBotsKnowledgeText();
  return (
    <View style={hidden ? hiddenStyle : undefined}>
      <SettingsDisclosureRow
        title={k("researchDedicatedTitle")}
        description={k("researchDedicatedHint")}
        testID="bot-research-dedicated"
      >
        <View style={styles.accessBody}>
          <ResearchWorkflowEntry {...entry} />
        </View>
      </SettingsDisclosureRow>
    </View>
  );
}
function ResearchSection({
  target,
  dot,
  model,
  ports,
  disabled,
  notify,
  children,
}: SectionProps & { dot: Dot; children?: ReactNode }) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const { snapshot } = state;
  const k = useBotsKnowledgeText();
  const [task, setTask] = useState("");
  const [queries, setQueries] = useState("");
  const [urls, setUrls] = useState("");
  const [archiveQuery, setArchiveQuery] = useState("");
  const [preparing, setPreparing] = useState(false);
  const shown = (snapshot?.archive ?? []).filter((row) =>
    `${row.draft.title} ${row.draft.query} ${row.draft.brief}`
      .toLocaleLowerCase()
      .includes(archiveQuery.toLocaleLowerCase()),
  );
  const prepare = useCallback(() => {
    let prepared: string;
    try {
      prepared = prepareBotsResearchTask({ question: task, queries, urls });
    } catch {
      notify(
        t(
          "Use up to three topic queries and five public HTTP(S) source URLs, one per line. (BOT_RESEARCH_INVALID)",
        ),
      );
      return;
    }
    setPreparing(true);
    void ports
      .prepareResearch?.({ ...target }, dot, prepared)
      .then(() =>
        notify(t("Research task prepared in the unsent Amble composer. Review and send it there.")),
      )
      .catch(() =>
        notify(
          t("Could not prepare research. Your question is still here. (BOT_KNOWLEDGE_UNAVAILABLE)"),
        ),
      )
      .finally(() => setPreparing(false));
  }, [task, queries, urls, ports, target, dot, notify, t]);
  const renderCapture = useCallback(
    (capture: BotResearchCapture, defaultOpen: boolean) => (
      <ResearchCaptureCard
        key={capture.id}
        capture={capture}
        model={model}
        target={target}
        disabled={disabled}
        notify={notify}
        defaultOpen={defaultOpen}
      />
    ),
    [model, target, disabled, notify],
  );
  return (
    <View style={styles.section}>
      {!snapshot?.binding?.policy.research && !!snapshot && (
        <Text style={styles.muted}>
          {t("Allow Research records above before preparing research.")}
        </Text>
      )}
      {!!snapshot?.binding?.policy.research && (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.text}>
            {k("researchStartTitle")}
          </Text>
          <Text style={styles.muted}>{k("researchStartHint")}</Text>
          <Field label={t(ports.renderResearch ? "Agent research question" : "Research question")}>
            <FormTextInput
              accessibilityLabel={t(
                ports.renderResearch ? "Agent research question" : "Research question",
              )}
              initialValue={task}
              onChangeText={setTask}
              maxLength={4000}
              multiline
              style={styles.editor}
            />
          </Field>
          <SettingsDisclosureRow title={k("researchMoreTitle")} testID="research-more">
            <View style={styles.accessBody}>
              <Field label={t("Topic queries (optional, up to three)")}>
                <FormTextInput
                  accessibilityLabel={t("Topic queries")}
                  initialValue={queries}
                  onChangeText={setQueries}
                  maxLength={3004}
                  multiline
                />
              </Field>
              <Field label={t("Public source URLs (optional, up to five)")}>
                <FormTextInput
                  accessibilityLabel={t("Public source URLs")}
                  initialValue={urls}
                  onChangeText={setUrls}
                  maxLength={20500}
                  multiline
                />
              </Field>
            </View>
          </SettingsDisclosureRow>
          <View style={styles.actions}>
            <Button
              disabled={disabled || preparing || !task.trim() || !ports.prepareResearch}
              onPress={prepare}
            >
              {t("Prepare research task")}
            </Button>
          </View>
        </View>
      )}
      {children}
      {(!!snapshot?.binding?.policy.research || hasSaved(snapshot)) && (
        <ResearchSaved
          state={state}
          shown={shown}
          archiveQuery={archiveQuery}
          onArchiveQuery={setArchiveQuery}
          renderCapture={renderCapture}
        />
      )}
    </View>
  );
}
function hasSaved(snapshot: BotsKnowledgeModelState["snapshot"]) {
  return !!snapshot && (!!snapshot.latestCapture || snapshot.archive.length > 0);
}
function ResearchSaved({
  state,
  shown,
  archiveQuery,
  onArchiveQuery,
  renderCapture,
}: {
  state: BotsKnowledgeModelState;
  shown: BotResearchCapture[];
  archiveQuery: string;
  onArchiveQuery(value: string): void;
  renderCapture(capture: BotResearchCapture, defaultOpen: boolean): ReactNode;
}) {
  const { t } = useTranslation();
  const k = useBotsKnowledgeText();
  const { snapshot } = state;
  const hasRecords = hasSaved(snapshot);
  return (
    <>
      <Text accessibilityRole="header" style={styles.text}>
        {k("researchSavedTitle")}
      </Text>
      {hasRecords && <Text style={styles.muted}>{k("researchSourcesNote")}</Text>}
      {!snapshot && !state.error && <Text style={styles.muted}>{k("stateLoading")}</Text>}
      {snapshot && !hasRecords && <Text style={styles.muted}>{k("researchEmpty")}</Text>}
      {snapshot?.latestCapture && (
        <>
          <Text style={styles.muted}>{t("Latest capture in this conversation")}</Text>
          {renderCapture(snapshot.latestCapture, true)}
        </>
      )}
      {!!snapshot?.archive.length && (
        <Field label={t("Search reusable archive")}>
          <FormTextInput
            accessibilityLabel={t("Search reusable archive")}
            initialValue={archiveQuery}
            onChangeText={onArchiveQuery}
            maxLength={1000}
          />
        </Field>
      )}
      {shown.map((capture) => renderCapture(capture, false))}
      {!!snapshot?.archive.length && !shown.length && (
        <Text style={styles.muted}>{t("No archived research matches.")}</Text>
      )}
    </>
  );
}
const failureKey = {
  SEARCH_UNAVAILABLE: "researchFailedSearch",
  SOURCE_DENIED: "researchFailedDenied",
  SOURCE_FAILED: "researchFailedSource",
  CANCELLED: "researchFailedCancelled",
} as const;
const outcomeKey = {
  complete: "outcomeComplete",
  partial: "outcomePartial",
  failed: "outcomeFailed",
  cancelled: "outcomeCancelled",
} as const;
const outcomeVariant = {
  complete: "success",
  partial: "warning",
  failed: "error",
  cancelled: "muted",
} as const;
function ResearchCaptureCard({
  capture,
  target,
  model,
  disabled,
  notify,
  defaultOpen,
}: Omit<SectionProps, "ports"> & { capture: BotResearchCapture; defaultOpen: boolean }) {
  const { t } = useTranslation();
  const k = useBotsKnowledgeText();
  const [open, setOpen] = useState(defaultOpen);
  const toggleOpen = useCallback(() => setOpen((value) => !value), []);
  const exportCapture = useCallback(() => {
    void exportBotsKnowledge(capture.draft.title, researchCaptureMarkdown(capture)).catch(() =>
      notify(t("Could not export research. (BOT_KNOWLEDGE_UNAVAILABLE)")),
    );
  }, [capture, notify, t]);
  const archive = useCallback(() => {
    void model.execute({
      action: "archive_capture",
      agentId: target.agentId,
      captureId: capture.id,
      archived: !capture.archived,
    });
  }, [model, target.agentId, capture.id, capture.archived]);
  const name = capture.draft.query || capture.draft.title;
  return (
    <View style={styles.record} testID="research-record">
      <Text selectable numberOfLines={open ? undefined : 2} style={styles.text}>
        {name}
      </Text>
      <View style={styles.row}>
        <StatusBadge
          label={k(outcomeKey[capture.draft.status])}
          variant={outcomeVariant[capture.draft.status]}
        />
        <Text selectable style={styles.muted}>
          {k("researchSourceCount", { count: capture.draft.sources.length })} ·{" "}
          {new Date(capture.origin.createdAt).toLocaleDateString()}
        </Text>
      </View>
      <Button
        variant="outline"
        accessibilityLabel={`${open ? k("researchHideDetails") : k("researchShowDetails")}: ${name}`}
        accessibilityState={open ? expandedState : collapsedState}
        onPress={toggleOpen}
      >
        {open ? k("researchHideDetails") : k("researchShowDetails")}
      </Button>
      {open && (
        <>
          <Text selectable style={styles.text}>
            {capture.draft.title}
          </Text>
          <Text selectable style={styles.text}>
            {capture.draft.brief}
          </Text>
          {!!capture.draft.sources.length && (
            <Text accessibilityRole="header" style={styles.muted}>
              {k("researchSourcesHeading")}
            </Text>
          )}
          {keyedRecords(capture.draft.sources).map(({ key, item }, index) => (
            <ResearchSource key={key} source={item} number={index + 1} notify={notify} />
          ))}
          {keyedRecords(capture.draft.limitations).map(({ key, item }) => (
            <Text key={key} style={styles.muted}>
              {t("Limitation")}: {item}
            </Text>
          ))}
          {!!capture.draft.errorCode && (
            <Text style={styles.error}>{k(failureKey[capture.draft.errorCode])}</Text>
          )}
          <Text selectable style={styles.muted}>
            {t("Agent-reported evidence")} · {new Date(capture.origin.createdAt).toLocaleString()}
          </Text>
          <View style={styles.row}>
            <Button variant="outline" onPress={exportCapture}>
              {t("Export brief and sources")}
            </Button>
            <Button variant="outline" disabled={disabled} onPress={archive}>
              {capture.archived ? t("Remove from archive") : t("Keep in research archive")}
            </Button>
          </View>
        </>
      )}
    </View>
  );
}
function ResearchSource({
  source,
  number,
  notify,
}: {
  source: BotResearchCapture["draft"]["sources"][number];
  number: number;
  notify(message: string): void;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => {
    void openExternalUrl(source.url).catch(() =>
      notify(t("Could not open source. (BOT_KNOWLEDGE_UNAVAILABLE)")),
    );
  }, [source.url, notify, t]);
  return (
    <View style={styles.section}>
      <Text selectable style={styles.text}>
        {number}. {source.title}
      </Text>
      <Text selectable style={styles.muted}>
        {source.url}
      </Text>
      <Text selectable style={styles.text}>
        {source.excerpt}
      </Text>
      <Button variant="ghost" onPress={open}>
        {t("Open source")}
      </Button>
    </View>
  );
}

const VIEW_LABELS = {
  all: "memoryViewAll",
  pinned: "memoryViewPinned",
  written: "memoryViewWritten",
  learned: "memoryViewLearned",
  archived: "memoryViewArchived",
} as const;
function MemoryViews({
  value,
  counts,
  curates,
  onChange,
}: {
  value: MemoryView;
  counts: Record<MemoryView, number>;
  curates: boolean;
  onChange(value: MemoryView): void;
}) {
  return (
    <View style={styles.row} testID="memory-views">
      {MEMORY_VIEWS.filter((name) => curates || (name !== "pinned" && name !== "archived")).map(
        (name) => (
          <MemoryViewButton
            key={name}
            name={name}
            count={counts[name]}
            selected={name === value}
            onChange={onChange}
          />
        ),
      )}
    </View>
  );
}
function MemoryViewButton({
  name,
  count,
  selected,
  onChange,
}: {
  name: MemoryView;
  count: number;
  selected: boolean;
  onChange(value: MemoryView): void;
}) {
  const k = useBotsKnowledgeText();
  const press = useCallback(() => onChange(name), [onChange, name]);
  const state = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      size="sm"
      variant={selected ? "secondary" : "ghost"}
      accessibilityState={state}
      onPress={press}
    >
      {`${k(VIEW_LABELS[name])} · ${count}`}
    </Button>
  );
}
function MemoryFilter({
  count,
  value,
  onChange,
}: {
  count: number;
  value: string;
  onChange(value: string): void;
}) {
  const k = useBotsKnowledgeText();
  if (count <= 5) return null;
  return (
    <Field label={k("memorySearch")}>
      <FormTextInput
        accessibilityLabel={k("memorySearch")}
        initialValue={value}
        onChangeText={onChange}
        maxLength={200}
      />
    </Field>
  );
}
function MemoryListState({
  loaded,
  total,
  shown,
}: {
  loaded: boolean;
  total: number;
  shown: number;
}) {
  const k = useBotsKnowledgeText();
  if (!loaded) return <Text style={styles.muted}>{k("memoryLoading")}</Text>;
  if (!total) return <Text style={styles.muted}>{k("memoryEmpty")}</Text>;
  return shown ? null : <Text style={styles.muted}>{k("memoryNoMatch")}</Text>;
}
interface MemoryDraft {
  id: string;
  title: string;
  text: string;
  revision: number;
  enabled: boolean;
}
/**
 * A lost revision race: remember what was being changed, drop the rejected request and reload so the
 * notice can show what is saved now. The person's form text is never touched.
 */
function useMemoryConflict({
  state,
  model,
  setDraft,
  createId,
  notify,
}: {
  state: BotsKnowledgeModelState;
  model: BotsKnowledgeModel;
  setDraft(update: (value: MemoryDraft) => MemoryDraft): void;
  createId(): string;
  notify(message: string): void;
}) {
  const k = useBotsKnowledgeText();
  const [conflict, setConflict] = useState<{
    action: "save_memory" | "delete_memory";
    memoryId: string;
  } | null>(null);
  const rejected = isMemoryConflict(state) ? state.pending : null;
  useEffect(() => {
    if (!rejected || (rejected.action !== "save_memory" && rejected.action !== "delete_memory"))
      return;
    setConflict({ action: rejected.action, memoryId: rejected.memoryId });
    model.acknowledgeRejected();
    void model.refresh();
  }, [rejected, model]);
  const current = conflict
    ? (state.snapshot?.memories.find((row) => row.id === conflict.memoryId) ?? null)
    : null;
  const keepMine = useCallback(() => {
    if (current) setDraft((value) => ({ ...value, revision: current.revision }));
    setConflict(null);
    notify(k("conflictKeepNotice"));
  }, [current, setDraft, notify, k]);
  const saveAsNew = useCallback(() => {
    setDraft((value) => ({ ...value, id: createId(), revision: 0 }));
    setConflict(null);
    notify(k("conflictSaveAsNewNotice"));
  }, [setDraft, createId, notify, k]);
  const dismiss = useCallback(() => setConflict(null), []);
  return { conflict, current, keepMine, saveAsNew, dismiss };
}
function filterMemories(memories: BotSpecialistMemory[], filter: string) {
  const needle = filter.trim().toLocaleLowerCase();
  return needle
    ? memories.filter((row) => `${row.title} ${row.text}`.toLocaleLowerCase().includes(needle))
    : memories;
}
function memorySnapshotLabel(snapshot: BotMemorySnapshot, t: (key: string) => string) {
  const state = snapshot.deleted ? t("Deleted") : snapshot.enabled ? t("On") : t("Off");
  return `${state} · ${snapshot.title}: ${snapshot.text}`;
}
function MemoryHistorySection({
  history,
  disabled,
  busy,
  onUndo,
}: {
  history: BotMemoryHistoryEntry[] | null;
  disabled: boolean;
  busy: boolean;
  onUndo(entry: BotMemoryHistoryEntry): void;
}) {
  const { t } = useTranslation();
  if (!history?.length) return null;
  return (
    <SettingsSection title={t("Recent memory changes")}>
      <View style={styles.section}>
        {history.map((entry) => {
          const who = entry.actor === "bot" ? t("Bot") : t("You");
          const action =
            entry.action === "create"
              ? t("added this memory")
              : entry.action === "edit"
                ? t("edited this memory")
                : entry.action === "delete"
                  ? t("deleted this memory")
                  : t("Bot proposed this memory");
          return (
            <View key={entry.id} style={styles.record}>
              <Text style={styles.text}>
                {who} · {action}
              </Text>
              <Text style={styles.muted} numberOfLines={3}>
                {t("Before")}: {entry.before ? memorySnapshotLabel(entry.before, t) : t("None")}
              </Text>
              <Text style={styles.muted} numberOfLines={3}>
                {t("After")}: {entry.after ? memorySnapshotLabel(entry.after, t) : t("None")}
              </Text>
              <View style={styles.actions}>
                <Button
                  variant="ghost"
                  disabled={disabled || busy || entry.undoneAt !== null}
                  onPress={() => onUndo(entry)}
                >
                  {entry.undoneAt !== null ? t("Undone") : t("Undo")}
                </Button>
              </View>
            </View>
          );
        })}
      </View>
    </SettingsSection>
  );
}
function MemoriesSection({
  target,
  dot,
  model,
  ports,
  disabled,
  notify,
  onTurnOnMemory,
  allOff,
}: SectionProps & { dot: Dot; onTurnOnMemory(): void; allOff: boolean }) {
  const { t } = useTranslation();
  const k = useBotsKnowledgeText();
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const { snapshot } = state;
  const [draft, setDraft] = useState(() => ({
    id: ports.createId(),
    title: "",
    text: "",
    revision: 0,
    enabled: true,
  }));
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<MemoryView>("all");
  const createId = ports.createId;
  const {
    conflict,
    current: conflictMemory,
    keepMine,
    saveAsNew,
    dismiss: dismissConflict,
  } = useMemoryConflict({ state, model, setDraft, createId, notify });
  const memories = snapshot?.memories ?? [];
  const marks = state.marks;
  const markOf = (memory: BotSpecialistMemory) => marks?.find((row) => row.memoryId === memory.id);
  // Without pins and archive (an older computer) those two views do not exist.
  const shownView = !marks && (view === "pinned" || view === "archived") ? "all" : view;
  const curated = curateMemories(
    memories,
    (memory) => ({
      written: memory.origin.method === "explicit-save",
      pinned: !!markOf(memory)?.pinned,
      archived: !!markOf(memory)?.archived,
    }),
    shownView,
  );
  const shownMemories = filterMemories(curated.shown, filter);
  const [projectOpen, setProjectOpen] = useState(false);
  const [projectBusy, setProjectBusy] = useState(false);
  const legacyProjectMemory =
    !ports.reviewProjectMemory && ports.projectMemory?.getState().conversationId === target.agentId
      ? ports.projectMemory
      : undefined;
  const edit = useCallback(
    (memory: BotSpecialistMemory) =>
      setDraft({
        id: memory.id,
        title: memory.title,
        text: memory.text,
        revision: memory.revision,
        enabled: memory.enabled,
      }),
    [],
  );
  const changeTitle = useCallback(
    (title: string) => setDraft((value) => ({ ...value, title })),
    [],
  );
  const changeText = useCallback((text: string) => setDraft((value) => ({ ...value, text })), []);
  const save = useCallback(async () => {
    const adding = draft.revision === 0;
    const result = await model.execute({
      action: "save_memory",
      agentId: target.agentId,
      memoryId: draft.id,
      expectedRevision: draft.revision,
      title: draft.title,
      text: draft.text,
      enabled: draft.enabled,
    });
    if (result?.type === "memory") {
      // An added memory clears the form for the next one; an edit stays open at its new revision.
      if (adding)
        setDraft({ id: ports.createId(), title: "", text: "", revision: 0, enabled: true });
      else edit(result.memory);
      notify(adding ? k("memoryAdded") : k("memorySaved"));
    }
  }, [model, target.agentId, draft, edit, notify, ports, k]);
  const newMemory = useCallback(
    () => setDraft({ id: ports.createId(), title: "", text: "", revision: 0, enabled: true }),
    [ports],
  );
  const undoMemory = useCallback(
    async (entry: BotMemoryHistoryEntry) => {
      const result = await model.execute({
        action: "undo_memory_change",
        agentId: target.agentId,
        historyId: entry.id,
      });
      if (result?.type === "memory-history") notify(t("Memory change undone."));
    },
    [model, target.agentId, notify, t],
  );
  const reviewMemory = useCallback(
    async (memory: BotSpecialistMemory) => {
      setProjectBusy(true);
      try {
        const result = await reviewBotsProjectMemory(target, memory, ports);
        if (result === "staged") setProjectOpen(true);
        else if (result === "unavailable")
          notify(
            t(
              "Load the project brief and finish its current draft before staging this memory. (BOT_KNOWLEDGE_CONFLICT)",
            ),
          );
      } catch {
        notify(
          t(
            "Could not open the selected conversation’s project brief. Its drafts are retained. (BOT_KNOWLEDGE_UNAVAILABLE)",
          ),
        );
      } finally {
        setProjectBusy(false);
      }
    },
    [target, ports, notify, t],
  );
  const toggleProject = useCallback(() => setProjectOpen((open) => !open), []);
  const useProject = useCallback(
    async (selection: { text: string }) => {
      if (ports.addContext) await ports.addContext(target, selection.text);
    },
    [ports, target],
  );
  const editing = draft.revision > 0;
  const bot = dot.name.trim() || t("Unnamed bot");
  return (
    <SettingsSection title={t("Explicit specialist memories")}>
      {!allOff && (
        <MemoryConsent snapshot={snapshot} disabled={disabled} onTurnOn={onTurnOnMemory} />
      )}
      <Text style={styles.muted}>{k("memoryWhat")}</Text>
      {conflict && (
        <MemoryConflict
          action={conflict.action}
          current={conflictMemory}
          ownsDraft={draft.id === conflict.memoryId}
          busy={state.busy}
          onKeepMine={keepMine}
          onSaveAsNew={saveAsNew}
          onDismiss={dismissConflict}
        />
      )}
      {(!!snapshot?.binding?.policy.memory || editing) && (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.text}>
            {editing ? k("memoryEditTitle") : k("memoryAddTitle")}
          </Text>
          {editing && (
            <Text style={styles.muted}>{k("memoryEditHint", { revision: draft.revision })}</Text>
          )}
          <Field label={t("Memory title")}>
            <FormTextInput
              key={`${draft.id}:title`}
              accessibilityLabel={t("Memory title")}
              initialValue={draft.title}
              onChangeText={changeTitle}
              maxLength={160}
            />
          </Field>
          <Field label={t("Memory text")}>
            <FormTextInput
              key={`${draft.id}:text`}
              accessibilityLabel={t("Memory text")}
              initialValue={draft.text}
              onChangeText={changeText}
              maxLength={4000}
              multiline
              style={styles.editor}
            />
          </Field>
          <View style={styles.row}>
            <Button
              disabled={
                disabled ||
                !draft.title.trim() ||
                !draft.text.trim() ||
                !snapshot?.binding?.policy.memory
              }
              onPress={save}
            >
              {editing ? k("memorySaveChanges") : k("memoryAdd")}
            </Button>
            {editing && (
              <Button variant="ghost" disabled={disabled} onPress={newMemory}>
                {k("memoryCancelEdit")}
              </Button>
            )}
          </View>
        </View>
      )}
      <Text accessibilityRole="header" style={styles.text}>
        {/* The same number as "All": an archived memory is counted under Archived only. */}
        {k("memorySavedTitle", { count: curated.counts.all })}
      </Text>
      {memories.length > 0 && (
        <MemoryViews
          value={shownView}
          counts={curated.counts}
          curates={!!marks}
          onChange={setView}
        />
      )}
      <MemoryFilter count={memories.length} value={filter} onChange={setFilter} />
      {shownMemories.map((memory) => (
        <MemoryCard
          key={memory.id}
          memory={memory}
          bot={bot}
          target={target}
          model={model}
          ports={ports}
          disabled={disabled}
          notify={notify}
          onEdit={edit}
          onReview={reviewMemory}
          projectBusy={projectBusy}
          canReview={!!(ports.reviewProjectMemory || legacyProjectMemory)}
          canRecall={!!snapshot?.binding?.policy.memory}
          curates={!!marks}
          pinned={!!markOf(memory)?.pinned}
          archived={!!markOf(memory)?.archived}
        />
      ))}
      <MemoryListState loaded={!!snapshot} total={memories.length} shown={shownMemories.length} />
      <MemoryHistorySection
        history={state.history}
        disabled={disabled}
        busy={state.busy}
        onUndo={(entry) => void undoMemory(entry)}
      />
      {legacyProjectMemory && (
        <Button variant="outline" onPress={toggleProject}>
          {projectOpen ? t("Hide project brief") : t("Open project brief")}
        </Button>
      )}
      {legacyProjectMemory && (
        <View style={!projectOpen ? hiddenStyle : undefined}>
          <ProjectMemoryPanel model={legacyProjectMemory} applying={false} onUse={useProject} />
        </View>
      )}
    </SettingsSection>
  );
}
function MemoryCard({
  memory,
  bot,
  target,
  model,
  ports,
  disabled,
  notify,
  onEdit,
  onReview,
  projectBusy,
  canReview,
  canRecall,
  curates,
  pinned,
  archived,
}: SectionProps & {
  memory: BotSpecialistMemory;
  bot: string;
  onEdit(memory: BotSpecialistMemory): void;
  onReview(memory: BotSpecialistMemory): Promise<void>;
  projectBusy: boolean;
  canReview: boolean;
  canRecall: boolean;
  curates: boolean;
  pinned: boolean;
  archived: boolean;
}) {
  const { t } = useTranslation();
  const k = useBotsKnowledgeText();
  const edit = useCallback(() => onEdit(memory), [onEdit, memory]);
  const toggle = useCallback(() => {
    void model.execute({
      action: "save_memory",
      agentId: target.agentId,
      memoryId: memory.id,
      expectedRevision: memory.revision,
      title: memory.title,
      text: memory.text,
      enabled: !memory.enabled,
    });
  }, [model, target.agentId, memory]);
  const recall = useCallback(async () => {
    const result = await model.execute({
      action: "recall_memories",
      agentId: target.agentId,
      memoryIds: [memory.id],
    });
    if (result?.type === "context") {
      try {
        await ports.addContext?.(target, result.text);
        notify(t("Memory added to the unsent request."));
      } catch {
        notify(t("Could not add memory to the request. (BOT_KNOWLEDGE_UNAVAILABLE)"));
      }
    }
  }, [model, target, memory.id, ports, notify, t]);
  const review = useCallback(() => {
    void onReview(memory);
  }, [onReview, memory]);
  const remove = useCallback(async () => {
    if (
      await ports.confirm({
        title: k("removeConfirmTitle"),
        message: `${memory.title}\n\n${k("removeConfirmMessage")}`,
        confirmLabel: k("memoryRemove"),
        destructive: true,
      })
    )
      await model.execute({
        action: "delete_memory",
        agentId: target.agentId,
        memoryId: memory.id,
        expectedRevision: memory.revision,
      });
  }, [ports, k, model, target.agentId, memory.id, memory.revision, memory.title]);
  const named = (label: string) => `${label}: ${memory.title}`;
  return (
    <View style={styles.record} testID="memory-record">
      <Text selectable style={styles.text}>
        {memory.title}
      </Text>
      <View style={styles.row}>
        <MemoryBadges enabled={memory.enabled} pinned={pinned} archived={archived} />
        <Text style={styles.muted}>{k("memoryScope", { bot })}</Text>
      </View>
      <Text selectable numberOfLines={3} style={styles.text}>
        {memory.text}
      </Text>
      <Text selectable style={styles.muted}>
        {memory.origin.method === "explicit-save"
          ? k("memoryByYou")
          : k("memoryLearnedBy", { bot })}{" "}
        · {t("Changed")} {new Date(memory.updatedAt).toLocaleString()} · {t("Revision")}{" "}
        {memory.revision}
      </Text>
      <View style={styles.row}>
        <Button
          variant="outline"
          disabled={disabled}
          accessibilityLabel={named(k("memoryEdit"))}
          onPress={edit}
        >
          {k("memoryEdit")}
        </Button>
        {/* An archived memory comes back with Restore, which puts its recall back as it was. */}
        {!archived && (
          <Button
            variant="outline"
            disabled={disabled}
            accessibilityLabel={named(memory.enabled ? t("Disable recall") : t("Enable recall"))}
            onPress={toggle}
          >
            {memory.enabled ? t("Disable recall") : t("Enable recall")}
          </Button>
        )}
        {curates && (
          <MemoryCurateButtons
            memory={memory}
            model={model}
            target={target}
            disabled={disabled || !canRecall}
            pinned={pinned}
            archived={archived}
          />
        )}
        <Button
          variant="outline"
          disabled={disabled || !memory.enabled || !ports.addContext || !canRecall}
          accessibilityLabel={named(t("Add to request"))}
          onPress={recall}
        >
          {t("Add to request")}
        </Button>
        {canReview && (
          <Button
            variant="outline"
            disabled={disabled || projectBusy}
            accessibilityLabel={named(t("Review in project brief"))}
            onPress={review}
          >
            {t("Review in project brief")}
          </Button>
        )}
        <Button
          variant="outline"
          disabled={disabled}
          accessibilityLabel={named(k("memoryRemove"))}
          onPress={remove}
        >
          {k("memoryRemove")}
        </Button>
      </View>
    </View>
  );
}

function MemoryBadges({
  enabled,
  pinned,
  archived,
}: {
  enabled: boolean;
  pinned: boolean;
  archived: boolean;
}) {
  const { t } = useTranslation();
  const k = useBotsKnowledgeText();
  if (archived) return <StatusBadge label={k("memoryArchived")} variant="muted" />;
  return (
    <>
      <StatusBadge
        label={enabled ? t("Recall enabled") : t("Recall disabled")}
        variant={enabled ? "success" : "muted"}
      />
      {pinned && <StatusBadge label={k("memoryPinned")} variant="success" />}
    </>
  );
}

function MemoryCurateButtons({
  memory,
  model,
  target,
  disabled,
  pinned,
  archived,
}: {
  memory: BotSpecialistMemory;
  model: BotsKnowledgeModel;
  target: BotsKnowledgeTarget;
  disabled: boolean;
  pinned: boolean;
  archived: boolean;
}) {
  const k = useBotsKnowledgeText();
  const mark = useCallback(
    (change: { pinned?: boolean; archived?: boolean }) =>
      void model.execute({
        action: "set_memory_mark",
        agentId: target.agentId,
        memoryId: memory.id,
        expectedRevision: memory.revision,
        ...change,
      }),
    [model, target.agentId, memory.id, memory.revision],
  );
  const pin = useCallback(() => mark({ pinned: !pinned }), [mark, pinned]);
  const archive = useCallback(() => mark({ archived: !archived }), [mark, archived]);
  const pinLabel = pinned ? k("memoryUnpin") : k("memoryPin");
  const archiveLabel = archived ? k("memoryRestore") : k("memoryArchive");
  return (
    <>
      {!archived && (
        <Button
          variant="outline"
          disabled={disabled}
          accessibilityLabel={`${pinLabel}: ${memory.title}`}
          onPress={pin}
        >
          {pinLabel}
        </Button>
      )}
      <Button
        variant="outline"
        disabled={disabled}
        accessibilityLabel={`${archiveLabel}: ${memory.title}`}
        onPress={archive}
      >
        {archiveLabel}
      </Button>
    </>
  );
}

function learningEligibility(snapshot: BotsKnowledgeModelState["snapshot"], reviewing: boolean) {
  const ready =
    !!snapshot?.binding?.enrollment.enabled && !!snapshot?.latestCapture?.learningEligible;
  return {
    canPrepare: !reviewing && ready && !!snapshot?.binding?.policy.learning,
    needsEvidence: !reviewing && !ready,
    learning: !!snapshot?.binding?.policy.learning,
    skillDelivery: !!snapshot?.binding?.policy.skillDelivery,
    enrolled: !!snapshot?.binding?.enrollment.enabled,
    eligible: !!snapshot?.latestCapture?.learningEligible,
  };
}
function LearningSection({
  target,
  model,
  ports,
  disabled,
  notify,
  chatTitle,
  show,
}: SectionProps & {
  chatTitle(agentId: string): string | undefined;
  /** Which proposals to draw: all when absent. `review` is one proposal, under its skill. */
  show?: "memory" | "none" | { review: string };
}) {
  const { t } = useTranslation();
  const k = useBotsKnowledgeText();
  const { snapshot } = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const [selected, setSelected] = useState<BotLearningProposal | null>(null);
  const [skills, setSkills] = useState<BotKnowledgeSkill[]>([]);
  const skillSelection = useMemo(
    () =>
      createBotsSkillSelection({
        canRead: () => model.isActive() && !model.getSnapshot().pending,
        read: async (chosen) => {
          const result = await model.execute({
            action: "read_skill",
            agentId: target.agentId,
            skillId: chosen.id,
            ...(chosen.projectId ? { projectId: chosen.projectId } : {}),
          });
          return result?.type === "skill" ? result.skill : null;
        },
      }),
    [model, target.agentId],
  );
  const [evidence, setEvidence] = useState<Record<string, BotResearchCapture>>({});
  const [proposalKind, setProposalKind] = useState<"memory" | "skill">("memory");
  const [preparing, setPreparing] = useState(false);
  const [preparingNewSkill, setPreparingNewSkill] = useState(false);
  const reviewing = typeof show === "object" ? show.review : null;
  const { learning, skillDelivery, enrolled, eligible, canPrepare, needsEvidence } =
    learningEligibility(snapshot, !!reviewing);
  const shown = shownProposals(snapshot, show);
  const pendingProposals = shown.filter((row) => row.decision === "pending");
  const closedProposals = shown.filter((row) => row.decision !== "pending");
  const skillNames = useAppliedSkillNames(target, ports, snapshot, !disabled);
  const captureName = useCaptureName(evidence, snapshot);
  const proposalDisplay = useMemo(
    () => ({ label: proposalKind === "memory" ? t("Memory") : t("Skill draft") }),
    [proposalKind, t],
  );
  const proposalOptions = useMemo(
    () => [
      { id: "memory", value: "memory", label: t("Memory") },
      { id: "skill", value: "skill", label: t("Skill draft") },
    ],
    [t],
  );
  const changeKind = useCallback(
    (value: string) => setProposalKind(value === "skill" ? "skill" : "memory"),
    [],
  );
  const prepare = useCallback(() => {
    const capture = snapshot?.latestCapture;
    if (!capture) return;
    setPreparing(true);
    const kind =
      proposalKind === "memory" ? "memory of at most 4000 characters" : "complete SKILL.md draft";
    void ports
      .addContext?.(
        target,
        "Prepare a reusable " +
          kind +
          " from Bots research capture " +
          capture.id +
          ". Read its actual evidence through " +
          botToolRef("read_bot_research") +
          " and use " +
          botToolRef("propose_bot_learning") +
          " with captureIds [" +
          JSON.stringify(capture.id) +
          "]. Explain uncertainty and propose only guidance supported by that evidence. The proposal must wait for owner review; do not save a memory, install a skill, or change instructions yourself.",
      )
      .then(() =>
        notify(t("Learning task added to the unsent request. Review and send it in Amble.")),
      )
      .catch(() => notify(t("Could not prepare the learning task. (BOT_KNOWLEDGE_UNAVAILABLE)")))
      .finally(() => setPreparing(false));
  }, [snapshot?.latestCapture, proposalKind, ports, target, notify, t]);
  const readEvidence = useCallback(
    async (id: string) => {
      const result = await model.execute({
        action: "read_capture",
        agentId: target.agentId,
        captureId: id,
      });
      if (result?.type === "capture")
        setEvidence((current) => ({ ...current, [id]: result.capture }));
    },
    [model, target.agentId],
  );
  const reviewDestination = useCallback(
    async (proposal: BotLearningProposal) => {
      const result = await model.execute({ action: "list_skills", agentId: target.agentId });
      if (result?.type === "skills") {
        skillSelection.reset();
        setSelected(proposal);
        setSkills(result.skills);
      }
    },
    [model, target.agentId, skillSelection],
  );
  const prepareNew = useCallback(
    async (proposal: BotLearningProposal) => {
      setPreparingNewSkill(true);
      try {
        await ports.prepareNewSkill?.(
          { ...target },
          {
            ...proposal,
            origin: { ...proposal.origin },
            captureIds: [...proposal.captureIds],
          },
        );
        notify(t("Project skill draft opened for destination review."));
      } catch {
        notify(
          t(
            "Could not prepare this project skill. Select an approved project on this computer and retry. (BOT_KNOWLEDGE_UNAVAILABLE)",
          ),
        );
      } finally {
        setPreparingNewSkill(false);
      }
    },
    [ports, target, notify, t],
  );
  const applied = useCallback(() => {
    setSelected(null);
    skillSelection.reset();
    notify(
      t(
        "Reviewed definition applied through the Amble skills catalog. Provider loading remains with the existing skill owner.",
      ),
    );
  }, [skillSelection, notify, t]);
  const body = (
    <>
      {canPrepare && (
        <View style={styles.section}>
          <SelectField
            label={t("Proposal type")}
            value={proposalKind}
            selectedDisplay={proposalDisplay}
            placeholder={t("Choose a proposal type")}
            emptyText={t("No proposal types")}
            options={proposalOptions}
            onChange={changeKind}
          />
          <Button
            disabled={
              disabled || preparing || !ports.addContext || !learning || !enrolled || !eligible
            }
            onPress={prepare}
          >
            {t("Prepare learning proposal")}
          </Button>
        </View>
      )}
      {needsEvidence && (
        <Text style={styles.muted}>
          {t(
            "Needs an enrolled conversation and an eligible research capture. Old history is never enrolled.",
          )}
        </Text>
      )}
      {!reviewing && pendingProposals.length > 0 && (
        <Text accessibilityRole="header" style={styles.text}>
          {k("proposalsWaitingTitle")}
        </Text>
      )}
      {[...pendingProposals, ...closedProposals].map((proposal) => (
        <Fragment key={proposal.id}>
          {!reviewing && proposal === closedProposals[0] && (
            <Text accessibilityRole="header" style={styles.text}>
              {k("proposalsHistoryTitle")}
            </Text>
          )}

          <LearningProposalCard
            proposal={proposal}
            target={target}
            model={model}
            ports={ports}
            disabled={disabled}
            notify={notify}
            evidence={evidence}
            readEvidence={readEvidence}
            onReviewDestination={reviewDestination}
            onPrepareNew={prepareNew}
            preparingNewSkill={preparingNewSkill}
            canDeliver={learning && skillDelivery}
            source={chatTitle(proposal.origin.agentId)}
            captureName={captureName}
            appliedName={appliedSkillName(skillNames, proposal)}
            decidedElsewhere={!!reviewing}
          />
        </Fragment>
      ))}
      {!show && !snapshot?.proposals.length && (
        <Text style={styles.muted}>{k("proposalsEmpty")}</Text>
      )}
      {selected && (
        <SkillDestination
          selected={selected}
          skills={skills}
          selection={skillSelection}
          target={target}
          model={model}
          ports={ports}
          disabled={disabled}
          canDeliver={skillDelivery}
          onApplied={applied}
        />
      )}
    </>
  );
  return <ProposalsFrame bare={!!reviewing}>{body}</ProposalsFrame>;
}

/** Under a skill the proposal is drawn bare; anywhere else it has its section. */
function ProposalsFrame({ bare, children }: { bare: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  if (bare) return <View style={styles.section}>{children}</View>;
  return (
    <SettingsSection
      title={t("Reviewed learning")}
      info={t(
        "Amble agents may propose reusable memories or complete skill drafts from explicitly eligible captures. Nothing is collected, trained, published or installed automatically.",
      )}
    >
      {children}
    </SettingsSection>
  );
}

function shownProposals(
  snapshot: BotsKnowledgeModelState["snapshot"],
  show: "memory" | "none" | { review: string } | undefined,
): BotLearningProposal[] {
  const all = snapshot?.proposals ?? [];
  if (!show) return all;
  if (show === "none") return [];
  if (show === "memory") return all.filter((row) => row.kind === "memory");
  return all.filter((row) => row.id === show.review);
}

/** One skill proposal's evidence, export, publication and application, under its skill. */
export function SkillProposalReview({
  target,
  proposalId,
  data,
  ports,
  onChanged,
}: {
  target: BotsKnowledgeTarget;
  proposalId: string;
  data: DotsData;
  ports: BotsKnowledgePanelPorts;
  /** A publication or an application went through, so the list is out of date. */
  onChanged(): void;
}) {
  const latest = useRef({ ports, onChanged });
  latest.current = { ports, onChanged };
  const alive = useRef(true);
  const [model] = useState(() =>
    createBotsKnowledgeModel(target, {
      request: async (serverId, request) => {
        const result = await latest.current.ports.request(serverId, request);
        if (request.action === "apply_skill") latest.current.onChanged();
        return result;
      },
      isCurrent: () => alive.current && latest.current.ports.supports(target.serverId),
      curates: (serverId) => !!latest.current.ports.curates?.(serverId),
    }),
  );
  const [watched] = useState<BotsKnowledgePanelPorts>(() => {
    const learning = ports.learning;
    if (!learning) return ports;
    return {
      ...ports,
      learning: {
        ...learning,
        request: async (serverId, request) => {
          const result = await learning.request(serverId, request);
          if (request.action === "publish") latest.current.onChanged();
          return result;
        },
      },
    };
  });
  useEffect(() => {
    alive.current = true;
    model.setActive(true);
    void model.refresh();
    return () => {
      alive.current = false;
      model.setActive(false);
    };
  }, [model]);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const [message, setMessage] = useState("");
  const chatTitle = useCallback(
    (agentId: string) => data.chats.find((chat) => chat.agentId === agentId)?.title || undefined,
    [data.chats],
  );
  return (
    <View style={styles.section}>
      <PendingRequest state={state} model={model} ports={watched} active notify={setMessage} />
      <LoadingNotice state={state} />
      {!!message && <Text style={styles.muted}>{message}</Text>}
      <LearningSection
        show={{ review: proposalId }}
        chatTitle={chatTitle}
        target={target}
        model={model}
        ports={watched}
        disabled={state.busy || !!state.pending}
        notify={setMessage}
      />
    </View>
  );
}
function ProposalCompare({
  proposal,
  target,
  ports,
}: {
  proposal: BotLearningProposal;
  target: BotsKnowledgeTarget;
  ports: BotsKnowledgePanelPorts;
}) {
  const load = useCallback(
    () => botProposalSubject(ports, target, proposal),
    [ports, target, proposal],
  );
  if (proposal.decision !== "pending" || proposal.kind !== "skill") return null;
  return <HostSkillCompare serverId={target.serverId} load={load} />;
}
interface ProposalProps extends SectionProps {
  proposal: BotLearningProposal;
  evidence: Record<string, BotResearchCapture>;
  readEvidence(id: string): Promise<void>;
  onReviewDestination(proposal: BotLearningProposal): Promise<void>;
  onPrepareNew(proposal: BotLearningProposal): Promise<void>;
  preparingNewSkill: boolean;
  canDeliver: boolean;
  /** The title of the conversation that proposed it, when this device knows it. */
  source?: string;
  captureName(id: string): string | undefined;
  appliedName?: string;
}
function LearningProposalCard({
  proposal,
  target,
  model,
  ports,
  disabled,
  notify,
  evidence,
  readEvidence,
  onReviewDestination,
  onPrepareNew,
  preparingNewSkill,
  canDeliver,
  source,
  captureName,
  appliedName,
  decidedElsewhere,
}: ProposalProps & {
  /** Approve and decline are on the skill itself. */
  decidedElsewhere?: boolean;
}) {
  const { t } = useTranslation();
  const skillReady =
    proposal.kind === "skill" && proposal.decision === "approved" && !proposal.appliedSkill;
  const approve = useCallback(async () => {
    if (
      !(await ports.confirm({
        title: proposal.kind === "memory" ? t("Save proposed memory?") : t("Approve skill draft?"),
        message:
          proposal.kind === "memory"
            ? t("Save this exact reviewed text as a specialist memory on this computer.")
            : t(
                "Approve this exact draft for a separate reviewed application to an existing editable Amble skill. Approval alone does not install it.",
              ),
        confirmLabel: proposal.kind === "memory" ? t("Save memory") : t("Approve draft"),
      }))
    )
      return;
    await model.execute({
      action: "decide_proposal",
      agentId: target.agentId,
      proposalId: proposal.id,
      expectedDigest: proposal.digest,
      decision: "approve",
    });
  }, [ports, proposal, t, model, target.agentId]);
  const decline = useCallback(() => {
    void model.execute({
      action: "decide_proposal",
      agentId: target.agentId,
      proposalId: proposal.id,
      expectedDigest: proposal.digest,
      decision: "decline",
    });
  }, [model, target.agentId, proposal.id, proposal.digest]);
  const exportDraft = useCallback(() => {
    void exportBotsKnowledge(proposal.title, proposal.content).catch(() =>
      notify(t("Could not export proposal. (BOT_KNOWLEDGE_UNAVAILABLE)")),
    );
  }, [proposal.title, proposal.content, notify, t]);
  const reviewDestination = useCallback(() => {
    void onReviewDestination(proposal);
  }, [onReviewDestination, proposal]);
  const prepareNew = useCallback(() => {
    void onPrepareNew(proposal);
  }, [onPrepareNew, proposal]);
  const k = useBotsKnowledgeText();
  return (
    <View style={styles.record} testID="learning-proposal">
      <Text style={styles.text}>{proposal.title}</Text>
      <View style={styles.row}>
        <StatusBadge
          label={proposal.kind === "memory" ? k("kindMemory") : k("kindSkill")}
          variant="muted"
        />
        <StatusBadge
          label={decisionLabel(proposal.decision, k)}
          variant={proposal.decision === "approved" ? "success" : "muted"}
        />
      </View>
      <Text selectable style={styles.text}>
        {proposal.content}
      </Text>
      <Text selectable style={styles.muted}>
        {source ? `${t("Source conversation")}: ${source} · ` : ""}
        {new Date(proposal.origin.createdAt).toLocaleString()}
      </Text>
      {proposal.captureIds.map((id, index) => (
        <ProposalEvidence
          key={id}
          id={id}
          name={captureName(id) ?? (proposal.captureIds.length > 1 ? String(index + 1) : undefined)}
          capture={evidence[id]}
          disabled={disabled}
          onRead={readEvidence}
        />
      ))}
      {proposal.decision === "pending" && <ApprovalConsequence kind={proposal.kind} />}
      <ProposalCompare proposal={proposal} target={target} ports={ports} />
      <View style={styles.row}>
        {!decidedElsewhere && proposal.decision === "pending" && (
          <DecisionButtons
            title={proposal.title}
            disabled={disabled}
            onApprove={approve}
            onReject={decline}
          />
        )}
        <Button variant="outline" onPress={exportDraft}>
          {t("Export draft")}
        </Button>
        {skillReady && (
          <Button variant="outline" disabled={disabled} onPress={reviewDestination}>
            {t("Review skill destination")}
          </Button>
        )}
        {skillReady && ports.prepareNewSkill && (
          <Button
            variant="outline"
            disabled={disabled || preparingNewSkill || !canDeliver}
            onPress={prepareNew}
          >
            {t("Review new project skill")}
          </Button>
        )}
        {proposal.kind === "skill" && proposal.decision === "approved" && ports.learning && (
          <BotsSkillPublication
            proposal={proposal}
            target={target}
            ports={ports}
            disabled={disabled}
            notify={notify}
          />
        )}
      </View>
      {skillReady && (
        <SkillReadyNotes hasPrepare={!!ports.prepareNewSkill} canDeliver={canDeliver} />
      )}
      {proposal.appliedSkill && (
        <Text selectable style={styles.muted}>
          {appliedName ? `${t("Applied to existing skill")}: ${appliedName}` : k("proposalApplied")}
        </Text>
      )}
    </View>
  );
}
/** A record already read, the newest or an archived one names its evidence before it is opened. */
function useCaptureName(
  evidence: Record<string, BotResearchCapture>,
  snapshot: BotsKnowledgeModelState["snapshot"],
) {
  return useCallback(
    (id: string) =>
      [evidence[id], snapshot?.latestCapture, ...(snapshot?.archive ?? [])].find(
        (row) => row?.id === id,
      )?.draft.title,
    [evidence, snapshot],
  );
}
function appliedSkillName(names: ReadonlyMap<string, string>, proposal: BotLearningProposal) {
  return names.get(proposal.appliedSkill?.id ?? "");
}
/** The names of the skills that approved drafts were applied to, read only when one was. */
function useAppliedSkillNames(
  target: BotsKnowledgeTarget,
  ports: BotsKnowledgePanelPorts,
  snapshot: BotsKnowledgeModelState["snapshot"],
  active: boolean,
): ReadonlyMap<string, string> {
  const [names, setNames] = useState<ReadonlyMap<string, string>>(() => new Map());
  const applied = (snapshot?.proposals ?? [])
    .flatMap((row) => row.appliedSkill?.id ?? [])
    .join("\n");
  const latest = useRef(ports);
  latest.current = ports;
  useEffect(() => {
    if (!applied || !active) return;
    let current = true;
    // A plain read beside the panel's own requests; without it the card just says it was applied.
    void latest.current
      .request(target.serverId, { action: "list_skills", agentId: target.agentId })
      .then((result) => {
        if (current && result.type === "skills")
          setNames(new Map(result.skills.map((skill) => [skill.id, skill.name])));
        return null;
      })
      .catch(() => null);
    return () => {
      current = false;
    };
  }, [applied, active, target.serverId, target.agentId]);
  return names;
}
function SkillReadyNotes({ hasPrepare, canDeliver }: { hasPrepare: boolean; canDeliver: boolean }) {
  const { t } = useTranslation();
  if (hasPrepare && canDeliver) return null;
  return (
    <Text style={styles.muted}>
      {hasPrepare
        ? t(
            "Allow Reviewed learning proposals and Apply approved skills before preparing a project skill.",
          )
        : t(
            "A new project skill requires a selected approved project and reviewed setup-import support on this computer. Research and draft export remain available.",
          )}
    </Text>
  );
}
function DecisionButtons({
  title,
  disabled,
  onApprove,
  onReject,
}: {
  title: string;
  disabled: boolean;
  onApprove(): void;
  onReject(): void;
}) {
  const k = useBotsKnowledgeText();
  return (
    <>
      <Button
        disabled={disabled}
        accessibilityLabel={`${k("proposalApprove")}: ${title}`}
        onPress={onApprove}
      >
        {k("proposalApprove")}
      </Button>
      <Button
        variant="outline"
        disabled={disabled}
        accessibilityLabel={`${k("proposalReject")}: ${title}`}
        onPress={onReject}
      >
        {k("proposalReject")}
      </Button>
    </>
  );
}
function decisionLabel(decision: BotLearningProposal["decision"], k: BotsKnowledgeText) {
  if (decision === "pending") return k("decisionPending");
  if (decision === "approved") return k("decisionApproved");
  return k("decisionRejected");
}
function ApprovalConsequence({ kind }: { kind: BotLearningProposal["kind"] }) {
  const k = useBotsKnowledgeText();
  return (
    <Text style={styles.muted}>
      {kind === "memory" ? k("approveMemoryConsequence") : k("approveSkillConsequence")}
    </Text>
  );
}
function ProposalEvidence({
  id,
  name,
  capture,
  disabled,
  onRead,
}: {
  id: string;
  name?: string;
  capture?: BotResearchCapture;
  disabled: boolean;
  onRead(id: string): Promise<void>;
}) {
  const { t } = useTranslation();
  const k = useBotsKnowledgeText();
  const read = useCallback(() => {
    void onRead(id);
  }, [onRead, id]);
  return (
    <View style={styles.section}>
      <Button variant="outline" disabled={disabled} onPress={read}>
        {name ? `${t("Review evidence")} · ${name}` : t("Review evidence")}
      </Button>
      {capture && (
        <>
          <Text selectable style={styles.text}>
            {capture.draft.title} · {k(outcomeKey[capture.draft.status])}
          </Text>
          <Text selectable style={styles.muted}>
            {capture.draft.query}
          </Text>
          <Text selectable style={styles.text}>
            {capture.draft.brief}
          </Text>
          {keyedRecords(capture.draft.sources).map(({ key, item }) => (
            <Text selectable key={key} style={styles.text}>
              {item.title}
              {"\n"}
              {item.url}
              {"\n"}
              {item.excerpt}
            </Text>
          ))}
          {keyedRecords(capture.draft.limitations).map(({ key, item }) => (
            <Text selectable key={key} style={styles.muted}>
              {item}
            </Text>
          ))}
        </>
      )}
    </View>
  );
}
function SkillDestination({
  selected,
  skills,
  selection,
  target,
  model,
  ports,
  disabled,
  canDeliver,
  onApplied,
}: {
  selected: BotLearningProposal;
  skills: BotKnowledgeSkill[];
  selection: ReturnType<typeof createBotsSkillSelection>;
  target: BotsKnowledgeTarget;
  model: BotsKnowledgeModel;
  ports: BotsKnowledgePanelPorts;
  disabled: boolean;
  canDeliver: boolean;
  onApplied(): void;
}) {
  const { t } = useTranslation();
  const { skill, key, busy } = useSyncExternalStore(
    selection.subscribe,
    selection.getSnapshot,
    selection.getSnapshot,
  );
  const selectedDisplay = useMemo(
    () => ({ label: busy ? t("Reading skill…") : skill?.name || t("Choose a skill") }),
    [busy, skill?.name, t],
  );
  const change = useCallback(
    (value: string) => {
      if (model.getSnapshot().busy || model.getSnapshot().pending || selection.getSnapshot().busy)
        return;
      const chosen = skills.find((entry) => botsSkillKey(entry) === value);
      if (chosen) void selection.select(chosen);
    },
    [model, selection, skills],
  );
  const apply = useCallback(async () => {
    if (
      !skill ||
      !(await ports.confirm({
        title: t("Replace existing skill definition?"),
        message:
          skill.name +
          "\n\n" +
          t(
            "Replace only this definition with the reviewed draft. Existing host and project authorization and revision checks apply.",
          ),
        confirmLabel: t("Apply reviewed skill"),
      }))
    )
      return;
    const result = await model.execute({
      action: "apply_skill",
      agentId: target.agentId,
      proposalId: selected.id,
      expectedDigest: selected.digest,
      skillId: skill.id,
      expectedRevision: skill.revision,
      ...(skill.projectId ? { projectId: skill.projectId } : {}),
    });
    if (result?.type === "proposal" && result.proposal.appliedSkill) onApplied();
  }, [skill, ports, t, model, target.agentId, selected.id, selected.digest, onApplied]);
  return (
    <View style={styles.section}>
      <Text style={styles.text}>
        {t("Apply approved draft")}: {selected.title}
      </Text>
      <Text style={styles.muted}>
        {t(
          "Choose an existing editable skill. Its current definition is replaced with the exact approved draft after review. Companion files and provider skill loading retain their existing Amble owners.",
        )}
      </Text>
      <SelectField
        label={t("Existing skill")}
        value={key}
        disabled={disabled || busy}
        selectedDisplay={selectedDisplay}
        placeholder={t("Choose a skill")}
        emptyText={t(
          "No editable skills. Export the draft to manage it through the existing skill owner.",
        )}
        options={skills.map((entry) => ({
          id: botsSkillKey(entry),
          value: botsSkillKey(entry),
          label: entry.name,
        }))}
        onChange={change}
      />
      {skill && (
        <>
          <Text style={styles.muted}>{t("Current definition")}</Text>
          <Text selectable style={styles.text}>
            {skill.content}
          </Text>
          <Text style={styles.muted}>{t("Approved replacement")}</Text>
          <Text selectable style={styles.text}>
            {selected.content}
          </Text>
          <Button disabled={disabled || !canDeliver} onPress={apply}>
            {t("Apply reviewed skill")}
          </Button>
          {!canDeliver && (
            <Text style={styles.muted}>
              {t("Allow Apply approved skills above before applying a definition.")}
            </Text>
          )}
        </>
      )}
    </View>
  );
}
