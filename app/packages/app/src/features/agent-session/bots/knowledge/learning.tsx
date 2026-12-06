import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  SongLearningModel,
  SongLearningRequest,
  SongLearningResult,
  SongPublishedSkill,
} from "@getpaseo/protocol/song-learning";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import type { BotsKnowledgeTarget } from "./model";
import { styles } from "./styles";
import { botToolRef } from "../bot-tool-names";
import { learningLoadFailureMessage } from "./learning-failure";
import { PublishedSkillEffectiveness } from "@/features/agent-learning/skill-effectiveness";

export const SONG_DISTILLATION_TASK = `Read ${botToolRef("read_bot_learning_evidence", "read_song_learning_evidence")} for this specialist. Use only its currently eligible, explicitly archived captures. Compare the original sources and limitations, and propose a concise reusable memory or complete SKILL.md with ${botToolRef("propose_bot_learning", "propose_song_learning")} using the exact capture IDs and current generation. Propose at most three items, and skip anything already saved or already proposed. Never include passwords, keys or tokens. Do not approve, publish, install or change any permission. If evidence is insufficient, report that and stop. Every proposal requires owner review.`;
export interface BotsLearningPanelPorts {
  request(serverId: string, request: SongLearningRequest): Promise<SongLearningResult>;
  supports(serverId: string): boolean;
  /** Canonical authorized same-specialist agents and their actual configured models. */
  listAgents?(
    target: BotsKnowledgeTarget,
  ): Promise<Array<{ id: string; label: string; model: SongLearningModel }>>;
  listSchedules?(
    target: BotsKnowledgeTarget,
    learningAgentId: string,
  ): Promise<Array<{ id: string; label: string }>>;
  /** Existing model picker/new-workspace owner; opens an unsent independent learning-agent draft. */
  prepareAgent?(target: BotsKnowledgeTarget, task: string): Promise<void>;
  /** Existing schedules review, exact selected independent canonical agent. No automatic schedule creation. */
  reviewSchedule?(
    target: BotsKnowledgeTarget,
    learningAgentId: string,
    task: string,
  ): Promise<void>;
  /** Existing schedule service pause/resume for the configured learning schedule. Owner session only. */
  setScheduleEnabled?(
    target: BotsKnowledgeTarget,
    scheduleId: string,
    enabled: boolean,
  ): Promise<void>;
}
type Status = Extract<SongLearningResult, { type: "status" }>;
export function BotsLearningSetup({
  target,
  ports,
  active,
  confirm,
  notify,
}: {
  target: BotsKnowledgeTarget;
  ports: BotsLearningPanelPorts;
  active: boolean;
  confirm(input: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
  }): Promise<boolean>;
  notify(message: string): void;
}) {
  const { t } = useTranslation();
  const translate = useRef(t);
  translate.current = t;
  const [status, setStatus] = useState<Status | null>(null);
  const [agents, setAgents] = useState<
    Array<{ id: string; label: string; model: SongLearningModel }>
  >([]);
  const [schedules, setSchedules] = useState<Array<{ id: string; label: string }>>([]);
  const [agentId, setAgentId] = useState("");
  const [scheduleId, setScheduleId] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const enabled = useRef(active);
  enabled.current = active;
  const latest = useRef(ports);
  latest.current = ports;
  const supported = ports.supports(target.serverId);
  const refresh = useCallback(async () => {
    const ticket = ++generation.current;
    if (!enabled.current || !latest.current.supports(target.serverId)) return;
    setBusy(true);
    try {
      const result = await latest.current.request(target.serverId, {
        action: "status",
        agentId: target.agentId,
      });
      const options = (await latest.current.listAgents?.(target)) ?? [];
      if (ticket !== generation.current || !enabled.current) return;
      if (result.type !== "status") throw new Error("SONG_LEARNING_UNAVAILABLE");
      setStatus(result);
      setAgents(options.filter((row) => row.id !== target.agentId));
    } catch (error) {
      if (ticket === generation.current && enabled.current)
        notify(learningLoadFailureMessage(error, translate.current));
    } finally {
      if (ticket === generation.current && enabled.current) setBusy(false);
    }
  }, [target, notify]);
  useEffect(() => {
    if (active && supported) void refresh();
    const epoch = generation;
    return () => {
      epoch.current++;
    };
  }, [active, supported, refresh]);
  const selectedAgentId = dirty ? agentId : (status?.configuration.learningAgentId ?? "");
  const selectedScheduleId = dirty ? scheduleId : (status?.configuration.scheduleId ?? "");
  useEffect(() => {
    let current = true;
    if (!active || !supported || !selectedAgentId || !ports.listSchedules) {
      setSchedules([]);
      return;
    }
    void ports
      .listSchedules(target, selectedAgentId)
      .then((rows) => {
        if (current) setSchedules(rows);
        return rows;
      })
      .catch(() => {
        if (current) setSchedules([]);
      });
    return () => {
      current = false;
    };
  }, [active, supported, selectedAgentId, ports, target]);
  const selectedAgent = agents.find((row) => row.id === selectedAgentId);
  const model = selectedAgent?.model ?? (!dirty ? status?.configuration.model : null);
  const agentDisplay = useMemo(
    () => ({ label: (selectedAgent?.label ?? selectedAgentId) || t("No learning agent") }),
    [selectedAgent?.label, selectedAgentId, t],
  );
  const scheduleDisplay = useMemo(
    () => ({
      label:
        (schedules.find((row) => row.id === selectedScheduleId)?.label ?? selectedScheduleId) ||
        t("No schedule"),
    }),
    [schedules, selectedScheduleId, t],
  );
  const chooseAgent = useCallback((value: string) => {
    setAgentId(value);
    setScheduleId("");
    setDirty(true);
  }, []);
  const chooseSchedule = useCallback(
    (value: string) => {
      setAgentId(selectedAgentId);
      setScheduleId(value);
      setDirty(true);
    },
    [selectedAgentId],
  );
  const save = useCallback(async () => {
    if (!status || busy || !enabled.current || (selectedAgentId && !model)) return;
    if (
      !(await confirm({
        title: t("Save learning setup?"),
        message: t(
          "Use this independent canonical conversation and its selected model for reviewed learning. The selected schedule keeps its existing enabled state. Saving creates no agent, schedule or provider request.",
        ),
        confirmLabel: t("Save setup"),
      }))
    )
      return;
    if (!enabled.current) return;
    setBusy(true);
    try {
      const result = await ports.request(target.serverId, {
        action: "configure",
        agentId: target.agentId,
        expectedRevision: status.configuration.revision,
        learningAgentId: selectedAgentId || null,
        model: model ?? null,
        scheduleId: selectedScheduleId || null,
      });
      if (!enabled.current) return;
      if (result.type !== "configuration") throw new Error("SONG_LEARNING_UNAVAILABLE");
      setStatus({ ...status, configuration: result.configuration });
      setDirty(false);
      notify(t("Learning setup saved."));
      await refresh();
    } catch {
      if (enabled.current)
        notify(
          t(
            "Learning setup was not confirmed. Refresh before retrying. (SONG_LEARNING_UNAVAILABLE)",
          ),
        );
    } finally {
      if (enabled.current) setBusy(false);
    }
  }, [
    status,
    busy,
    selectedAgentId,
    selectedScheduleId,
    model,
    confirm,
    t,
    ports,
    target,
    notify,
    refresh,
  ]);
  const prepare = useCallback(() => {
    void ports
      .prepareAgent?.(target, SONG_DISTILLATION_TASK)
      .catch(() =>
        notify(t("Could not prepare a learning conversation. (SONG_LEARNING_UNAVAILABLE)")),
      );
  }, [ports, target, notify, t]);
  const reviewSchedule = useCallback(() => {
    if (selectedAgentId)
      void ports
        .reviewSchedule?.(target, selectedAgentId, SONG_DISTILLATION_TASK)
        .catch(() => notify(t("Could not open schedule review. (SONG_LEARNING_UNAVAILABLE)")));
  }, [ports, target, selectedAgentId, notify, t]);
  const learningReady =
    !!status?.configuration.learningAgentId &&
    !!status.configuration.scheduleId &&
    !!status.schedule &&
    !dirty;
  const learningOn = learningReady && status?.schedule?.enabled === true;
  const toggleLearning = useCallback(
    async (next: boolean) => {
      const targetScheduleId = status?.configuration.scheduleId;
      if (!targetScheduleId || busy || !enabled.current || !ports.setScheduleEnabled) return;
      if (
        next &&
        !(await confirm({
          title: t("botsLearning.confirmTitle", { defaultValue: "Learn from my chats?" }),
          message: t("botsLearning.confirmMessage", {
            defaultValue:
              "On its schedule, a separate learning conversation reads the research notes you archived for this Bot and proposes memories and skills. You approve or dismiss each one. Nothing changes without your approval.",
          }),
          confirmLabel: t("botsLearning.confirmOn", { defaultValue: "Turn on" }),
        }))
      )
        return;
      if (!enabled.current) return;
      setBusy(true);
      try {
        await ports.setScheduleEnabled(target, targetScheduleId, next);
        if (enabled.current) await refresh();
      } catch {
        if (enabled.current)
          notify(
            t("botsLearning.failed", {
              defaultValue: "Couldn't change the learning schedule. Nothing was changed.",
            }),
          );
      } finally {
        if (enabled.current) setBusy(false);
      }
    },
    [status, busy, ports, target, confirm, notify, refresh, t],
  );
  return (
    <SettingsSection title={t("Learning model and schedule")}>
      {!supported ? (
        <Text style={styles.muted}>
          {t(
            "This computer needs Bots learning support. Existing proposals and export remain available.",
          )}
        </Text>
      ) : (
        <LearningSetupFields
          active={active}
          busy={busy}
          dirty={dirty}
          target={target}
          ports={ports}
          status={status}
          agents={agents}
          schedules={schedules}
          selectedAgentId={selectedAgentId}
          selectedScheduleId={selectedScheduleId}
          agentDisplay={agentDisplay}
          scheduleDisplay={scheduleDisplay}
          model={model}
          confirm={confirm}
          notify={notify}
          refresh={refresh}
          prepare={prepare}
          reviewSchedule={reviewSchedule}
          save={save}
          chooseAgent={chooseAgent}
          chooseSchedule={chooseSchedule}
          learningReady={learningReady}
          learningOn={learningOn}
          toggleLearning={toggleLearning}
        />
      )}
    </SettingsSection>
  );
}
interface LearningSetupFieldsProps {
  active: boolean;
  busy: boolean;
  dirty: boolean;
  target: BotsKnowledgeTarget;
  ports: BotsLearningPanelPorts;
  status: Status | null;
  agents: Array<{ id: string; label: string; model: SongLearningModel }>;
  schedules: Array<{ id: string; label: string }>;
  selectedAgentId: string;
  selectedScheduleId: string;
  agentDisplay: { label: string };
  scheduleDisplay: { label: string };
  model: SongLearningModel | null | undefined;
  confirm(input: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
  }): Promise<boolean>;
  notify(message: string): void;
  refresh(): Promise<void>;
  prepare(): void;
  reviewSchedule(): void;
  save(): Promise<void>;
  chooseAgent(value: string): void;
  chooseSchedule(value: string): void;
  learningReady: boolean;
  learningOn: boolean;
  toggleLearning(next: boolean): void;
}
function LearningSetupFields({
  active,
  busy,
  dirty,
  target,
  ports,
  status,
  agents,
  schedules,
  selectedAgentId,
  selectedScheduleId,
  agentDisplay,
  scheduleDisplay,
  model,
  confirm,
  notify,
  refresh,
  prepare,
  reviewSchedule,
  save,
  chooseAgent,
  chooseSchedule,
  learningReady,
  learningOn,
  toggleLearning,
}: LearningSetupFieldsProps) {
  const { t } = useTranslation();
  return (
    <>
      <View style={styles.row}>
        <Text style={styles.text}>
          {t("botsLearning.switch", { defaultValue: "Learn from my chats" })}
        </Text>
        <Switch
          value={learningOn}
          disabled={!active || busy || !learningReady || !ports.setScheduleEnabled}
          onValueChange={toggleLearning}
          accessibilityLabel={t("botsLearning.switch", { defaultValue: "Learn from my chats" })}
          testID="bots-learn-from-chats"
        />
      </View>
      <Text style={styles.muted}>
        {learningReady
          ? t("botsLearning.hint", {
              defaultValue:
                "Off by default. When on, a separate learning conversation runs on the schedule below and proposes memories and skills for you to review under Reviewed learning. It never approves anything itself.",
            })
          : t("botsLearning.needsSetup", {
              defaultValue:
                "To turn this on, choose a learning conversation and a schedule below, then save the setup.",
            })}
      </Text>
      <Text style={styles.muted}>
        {t(
          "Choose an independent Amble conversation with its own model. Only originally enrolled, explicitly archived evidence is collected; every result remains a proposal for review.",
        )}
      </Text>
      <SelectField
        label={t("Learning conversation")}
        value={selectedAgentId}
        selectedDisplay={agentDisplay}
        placeholder={t("Choose a learning conversation")}
        emptyText={t("Prepare an independent learning conversation first")}
        disabled={!active || busy}
        options={[
          { id: "none", value: "", label: t("No learning agent") },
          ...agents.map((row) => ({ id: row.id, value: row.id, label: row.label })),
        ]}
        onChange={chooseAgent}
      />
      {model && (
        <Text selectable style={styles.text}>
          {t("Learning model")}: {model.provider} / {model.model}
        </Text>
      )}
      {ports.prepareAgent && (
        <Button variant="outline" disabled={!active || busy} onPress={prepare}>
          {t("Prepare learning conversation")}
        </Button>
      )}
      <SelectField
        label={t("Learning schedule")}
        value={selectedScheduleId}
        selectedDisplay={scheduleDisplay}
        placeholder={t("Choose an existing schedule")}
        emptyText={t("No schedules for this learning conversation")}
        disabled={!active || busy || !selectedAgentId}
        options={[
          { id: "none", value: "", label: t("No schedule") },
          ...schedules.map((row) => ({ id: row.id, value: row.id, label: row.label })),
        ]}
        onChange={chooseSchedule}
      />
      {ports.reviewSchedule && (
        <Button
          variant="outline"
          disabled={!active || busy || !selectedAgentId}
          onPress={reviewSchedule}
        >
          {t("Review learning schedule")}
        </Button>
      )}
      {status?.schedule && (
        <Text style={styles.muted}>
          {status.schedule.enabled ? t("Schedule enabled") : t("Schedule paused")} ·{" "}
          {status.schedule.nextRunAt ?? t("No next run")}
        </Text>
      )}
      <View style={styles.row}>
        <Button
          disabled={!active || busy || !dirty || (!!selectedAgentId && !model)}
          onPress={save}
        >
          {t("Save learning setup")}
        </Button>
        <Button variant="outline" disabled={!active || busy} onPress={refresh}>
          {t("Refresh learning setup")}
        </Button>
      </View>
      <PublishedSkills
        status={status}
        target={target}
        ports={ports}
        active={active && !busy}
        confirm={confirm}
        notify={notify}
        refresh={refresh}
      />
    </>
  );
}
function PublishedSkills({
  status,
  target,
  ports,
  active,
  confirm,
  notify,
  refresh,
}: {
  status: Status | null;
  target: BotsKnowledgeTarget;
  ports: BotsLearningPanelPorts;
  active: boolean;
  confirm(input: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
  }): Promise<boolean>;
  notify(message: string): void;
  refresh(): Promise<void>;
}) {
  const { t } = useTranslation();
  const withdraw = useCallback(
    async (id: string, digest: string) => {
      if (
        !active ||
        !(await confirm({
          title: t("Withdraw published skill?"),
          message: t(
            "Future tool reads of this published version will be denied, including existing delivery snapshots. The approved proposal and project files are preserved.",
          ),
          confirmLabel: t("Withdraw skill"),
          destructive: true,
        }))
      )
        return;
      try {
        await ports.request(target.serverId, {
          action: "withdraw",
          agentId: target.agentId,
          skillId: id,
          expectedDigest: digest,
        });
        await refresh();
      } catch {
        notify(
          t("Withdrawal was not confirmed. Refresh before retrying. (SONG_LEARNING_UNAVAILABLE)"),
        );
      }
    },
    [active, confirm, t, ports, target, refresh, notify],
  );
  return (
    <View style={styles.section}>
      <Text style={styles.text}>{t("Published specialist skills")}</Text>
      {!status?.skills.length && (
        <Text style={styles.muted}>
          {t(
            "No published skills. Approve a skill proposal, then publish its exact reviewed version.",
          )}
        </Text>
      )}
      {status?.skills.map((skill) => (
        <View key={skill.id}>
          <PublishedSkill skill={skill} active={active} withdraw={withdraw} />
          <PublishedSkillEffectiveness
            serverId={target.serverId}
            workspaceId={target.workspaceId}
            skill={skill}
            versions={status.skills}
            active={active}
          />
        </View>
      ))}
    </View>
  );
}
function PublishedSkill({
  skill,
  active,
  withdraw,
}: {
  skill: SongPublishedSkill;
  active: boolean;
  withdraw(id: string, digest: string): Promise<void>;
}) {
  const { t } = useTranslation();
  const onWithdraw = useCallback(() => {
    void withdraw(skill.id, skill.digest);
  }, [withdraw, skill.id, skill.digest]);
  return (
    <View style={styles.record}>
      <Text selectable style={styles.text}>
        {skill.name} · {skill.withdrawn ? t("Withdrawn") : t("Published")}
      </Text>
      <Text selectable style={styles.muted}>
        {skill.digest}
      </Text>
      {!skill.withdrawn && (
        <Button variant="outline" disabled={!active} onPress={onWithdraw}>
          {t("Withdraw skill")}
        </Button>
      )}
    </View>
  );
}
