import {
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
  BotLearningProposal,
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
import { RefreshCw } from "lucide-react-native";
import type { ProjectMemoryModel } from "@/features/knowledge-and-memory/project-memory";
import { openExternalUrl } from "@/utils/open-external-url";
import type { Dot, DotChat, DotsData } from "../model";
import {
  createBotsKnowledgeModel,
  researchCaptureMarkdown,
  type BotsKnowledgeModel,
  type BotsKnowledgeModelState,
  type BotsKnowledgeTarget,
} from "./model";
import { exportBotsKnowledge } from "./export";
import { styles } from "./styles";
import { BotsKnowledgeCleanup } from "./cleanup";
import { BotsLearningSetup, type BotsLearningPanelPorts } from "./learning";
import { prepareBotsResearchTask } from "./research-task";
import type { BotsSkillsListProps } from "./skills-list";
import { BotsPendingList } from "../suggestions/pending-list";
import {
  authoringSuggestions,
  knowledgeSuggestions,
  mergeSuggestions,
  type AuthoringSuggestionRow,
  type BotSuggestion,
} from "../suggestions/model";
import { createSuggestionsPorts } from "../suggestions/wire";
import { useHostFeature } from "@/runtime/host-features";
import { LearningStatusCard, type StartLearningResult } from "./learning-status-card";
import { curateMemories, MEMORY_VIEWS, type MemoryView } from "./curation";
import { MemoryConflict } from "./memory-notices";
import { useBotsKnowledgeText } from "./strings";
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
  /** Opens the chat where a suggestion waits. Absent where the panel cannot reach it. */
  openChat?(chat: DotChat): void;
  /** Open the real reviewed project setup-import owner. This prepares a draft, not an applied-skill receipt. */
  prepareNewSkill?(target: BotsKnowledgeTarget, proposal: BotLearningProposal): Promise<void>;
  /** Legacy exact-scope callers only. A conversation picker must prefer reviewProjectMemory. */
  projectMemory?: ProjectMemoryModel;
  learning?: BotsLearningPanelPorts;
  renderResearch?(target: BotsKnowledgeTarget, active: boolean, onCaptured: () => void): ReactNode;
  /** The saved-skills list (search and delete). Absent where the computer's skill catalog is not reachable. */
  renderSkills?(props: BotsSkillsListProps): ReactNode;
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
export function BotsKnowledgePanel({
  data,
  chat,
  dot,
  ports,
  active = true,
  initialTab = "research",
}: {
  data: DotsData;
  chat: DotChat | null;
  dot: Dot | null;
  ports: BotsKnowledgePanelPorts;
  active?: boolean;
  initialTab?: "research" | "memories" | "learning";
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
}: {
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
  const notify = useCallback((message: string) => {
    if (alive.current && current.current) setFeedback({ tab: shownTab.current, text: message });
  }, []);
  const notifyLearning = useCallback((message: string) => {
    if (alive.current && current.current) setFeedback({ tab: "learning", text: message });
  }, []);
  const refresh = useCallback(() => {
    void model.refresh();
  }, [model]);
  const enabled = Object.values(policy).filter(Boolean).length;
  const allOff = !!state.snapshot && enabled === 0;
  // Nothing was read at all: the notice and the switches are all there is to show.
  const blocked = !state.snapshot && !!state.error && !state.pending;
  const tabOptions = useMemo(
    () => [
      { value: "research" as const, label: t("Research") },
      { value: "memories" as const, label: t("Memories") },
      { value: "learning" as const, label: t("Learning") },
    ],
    [t],
  );
  // Skill changes the Bot proposed are in the skill-authoring store, not the knowledge snapshot.
  // A host that does not advertise them has none to show here.
  const suggestionsSupported = useHostFeature(target.serverId, "botSuggestions");
  const authoringPorts = useMemo(
    () =>
      suggestionsSupported
        ? createSuggestionsPorts(target.serverId, target.agentId).authoring
        : undefined,
    [suggestionsSupported, target.serverId, target.agentId],
  );
  const [authoringRows, setAuthoringRows] = useState<readonly AuthoringSuggestionRow[]>([]);
  const loadAuthoring = useCallback(async () => {
    if (!authoringPorts) return;
    try {
      setAuthoringRows(await authoringPorts.list());
    } catch {
      setAuthoringRows([]);
    }
  }, [authoringPorts]);
  useEffect(() => {
    if (active) void loadAuthoring();
  }, [active, loadAuthoring, state.snapshot]);
  const pendingItems = useMemo(
    () =>
      mergeSuggestions(
        state.snapshot
          ? knowledgeSuggestions(state.snapshot.proposals, {
              agentId: target.agentId,
              dotId: target.dotId,
            })
          : [],
        authoringSuggestions(authoringRows, { agentId: target.agentId, dotId: target.dotId }),
      ),
    [state.snapshot, authoringRows, target.agentId, target.dotId],
  );
  const dismissPending = useCallback(
    (item: BotSuggestion) => {
      if (item.store === "authoring") {
        void authoringPorts?.reject(item.id).then(loadAuthoring, loadAuthoring);
        return;
      }
      void model.execute({
        action: "decide_proposal",
        agentId: target.agentId,
        proposalId: item.id,
        expectedDigest: item.digest,
        decision: "decline",
      });
    },
    [model, target.agentId, authoringPorts, loadAuthoring],
  );
  const chatOf = useCallback(
    (item: BotSuggestion) =>
      data.chats.find((entry) => !!item.chatAgentId && entry.agentId === item.chatAgentId),
    [data.chats],
  );
  const openChat = ports.openChat;
  const openPendingChat = useMemo(
    () =>
      openChat
        ? (item: BotSuggestion) => {
            const found = chatOf(item);
            if (found) openChat(found);
          }
        : undefined,
    [openChat, chatOf],
  );
  const canOpenChat = useCallback((item: BotSuggestion) => !!chatOf(item), [chatOf]);
  const pendingList = (
    <BotsPendingList
      items={pendingItems}
      botName={dot.name.trim() || t("Unnamed bot")}
      disabled={disabled}
      chatTitle={chatTitle}
      onOpenChat={openPendingChat}
      canOpenChat={canOpenChat}
      onDismiss={dismissPending}
    />
  );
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
        <View style={styles.accessNotice} accessibilityRole="alert" testID="knowledge-state">
          <View style={styles.noticeText}>
            <Text style={styles.text}>{k(stateHeadline(state.error ?? "", false))}</Text>
            <Text style={styles.muted}>
              {k(stateNextStep(state.error ?? "", false))} ({state.error})
            </Text>
          </View>
          {switches}
        </View>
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
        {pendingList}
        <SegmentedControl value={tab} onValueChange={setTab} options={tabOptions} />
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
        <View style={tab !== "memories" ? hiddenStyle : undefined}>
          <MemoriesSection
            target={target}
            dot={dot}
            model={model}
            ports={ports}
            disabled={disabled}
            notify={notify}
          />
        </View>
        <View style={tab !== "learning" ? hiddenStyle : styles.section}>
          <LearningStatusCard
            snapshot={state.snapshot}
            error={state.error}
            start={startLearning}
            notify={notify}
          />
          {ports.renderSkills?.({
            target,
            botName: dot.name.trim() || t("Unnamed bot"),
            computerName: ports.computerName?.(target.serverId) ?? k("computerSaved"),
            proposals: state.snapshot?.proposals ?? [],
            disabled: disabled || tab !== "learning",
          })}
          {ports.learning && (
            <SettingsDisclosureRow
              title={t("Learning model and schedule")}
              testID="bot-learning-setup"
            >
              <View style={styles.accessBody}>
                <BotsLearningSetup
                  bare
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
        <BotsKnowledgeCleanup
          botName={botName}
          target={target}
          model={model}
          ports={ports}
          disabled={disabled}
          notify={notify}
        />
      </View>
    </View>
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
  if (count === 0) return null;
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
/**
 * A lost revision race on a remove: say what changed and reload. The person's records are never
 * touched by a stale request.
 */
function useRemoveConflict({
  state,
  model,
}: {
  state: BotsKnowledgeModelState;
  model: BotsKnowledgeModel;
}) {
  const [conflict, setConflict] = useState<{ memoryId: string } | null>(null);
  const rejected = isMemoryConflict(state) ? state.pending : null;
  useEffect(() => {
    if (!rejected || rejected.action !== "delete_memory") return;
    setConflict({ memoryId: rejected.memoryId });
    model.acknowledgeRejected();
    void model.refresh();
  }, [rejected, model]);
  const current = conflict
    ? (state.snapshot?.memories.find((row) => row.id === conflict.memoryId) ?? null)
    : null;
  const dismiss = useCallback(() => setConflict(null), []);
  return { conflict, current, dismiss };
}
function filterMemories(memories: BotSpecialistMemory[], filter: string) {
  const needle = filter.trim().toLocaleLowerCase();
  return needle
    ? memories.filter((row) => `${row.title} ${row.text}`.toLocaleLowerCase().includes(needle))
    : memories;
}
/** Saved memories to look through, search and delete. A Bot suggests new ones in chat. */
function MemoriesSection({
  target,
  dot,
  model,
  ports,
  disabled,
  notify,
}: SectionProps & { dot: Dot }) {
  const { t } = useTranslation();
  const k = useBotsKnowledgeText();
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const { snapshot } = state;
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<MemoryView>("all");
  const {
    conflict,
    current: conflictMemory,
    dismiss: dismissConflict,
  } = useRemoveConflict({
    state,
    model,
  });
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
  const bot = dot.name.trim() || t("Unnamed bot");
  return (
    <SettingsSection title={t("Memories")}>
      <Text style={styles.muted}>{k("memoryWhat")}</Text>
      {conflict && (
        <MemoryConflict
          action="delete_memory"
          current={conflictMemory}
          ownsDraft={false}
          busy={state.busy}
          onKeepMine={dismissConflict}
          onSaveAsNew={dismissConflict}
          onDismiss={dismissConflict}
        />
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
          canCurate={!!snapshot?.binding?.policy.memory}
          curates={!!marks}
          pinned={!!markOf(memory)?.pinned}
          archived={!!markOf(memory)?.archived}
        />
      ))}
      <MemoryListState loaded={!!snapshot} total={memories.length} shown={shownMemories.length} />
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
  canCurate,
  curates,
  pinned,
  archived,
}: SectionProps & {
  memory: BotSpecialistMemory;
  bot: string;
  canCurate: boolean;
  curates: boolean;
  pinned: boolean;
  archived: boolean;
}) {
  const { t } = useTranslation();
  const k = useBotsKnowledgeText();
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
          ? k("memoryAddedByYou")
          : k("memorySuggestedBy", { bot })}{" "}
        · {t("Changed")} {new Date(memory.updatedAt).toLocaleString()}
      </Text>
      <View style={styles.row}>
        {curates && (
          <MemoryCurateButtons
            memory={memory}
            model={model}
            target={target}
            disabled={disabled || !canCurate}
            pinned={pinned}
            archived={archived}
          />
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
