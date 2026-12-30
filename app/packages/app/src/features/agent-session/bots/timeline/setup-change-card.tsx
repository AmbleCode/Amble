import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { BotKnowledgeSkillGrant } from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { generateDraftId } from "@/stores/draft-keys";
import { dotsRepository } from "../device-store";
import { styles as buttons } from "../bot-extras/fields";
import { useModelName } from "../bot-extras/model-name";
import { botExtrasStore, useBotExtras } from "../bot-extras/store";
import { styles } from "../styles";
import {
  planTeamChange,
  type BotsSetupChange,
  type BotsSetupSuggestion,
  type BotsTeamChange,
} from "./setup-change";

interface CardProps {
  serverId: string;
  agentId: string;
  suggestion: BotsSetupSuggestion;
}

/** The card's frame: what would change, why, and the one button that does it. */
function Card({
  title,
  lines,
  reason,
  note,
  onApply,
  busy,
}: {
  title: string;
  lines: readonly string[];
  reason: string;
  /** Shown instead of the button: done, or why it cannot be applied. */
  note: string | null;
  onApply: () => void;
  busy?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.card} testID="bot-setup-card">
      <Text style={styles.title}>{title}</Text>
      {lines.map((line) => (
        <Text key={line} style={styles.text}>
          {line}
        </Text>
      ))}
      <Text style={styles.muted}>{reason}</Text>
      <View style={buttons.actions}>
        {note ? (
          <Text style={styles.muted} testID="bot-setup-note">
            {note}
          </Text>
        ) : (
          <Button variant="outline" onPress={onApply} disabled={busy} testID="bot-setup-apply">
            {t("botExtras.setup.apply")}
          </Button>
        )}
      </View>
    </View>
  );
}

function TeamCard({ suggestion, change }: CardProps & { change: BotsTeamChange }) {
  const { t } = useTranslation();
  const snapshot = useSyncExternalStore(
    dotsRepository.subscribe,
    dotsRepository.getSnapshot,
    dotsRepository.getSnapshot,
  );
  const extras = useBotExtras();
  const [newId] = useState(generateDraftId);
  const [failed, setFailed] = useState(false);
  const plan = planTeamChange({
    data: snapshot.data,
    teamInstructions: extras.teamInstructions,
    change,
    newId,
  });
  const apply = useCallback(() => {
    // Planned again from what the device holds now, not from what the card was drawn with.
    const now = planTeamChange({
      data: dotsRepository.getSnapshot().data,
      teamInstructions: botExtrasStore.getSnapshot().teamInstructions,
      change,
      newId,
    });
    if (now.state !== "ready" || !dotsRepository.change(() => now.data)) {
      setFailed(now.state === "ready");
      return;
    }
    const { instructions, projectId } = now;
    if (instructions === undefined) return;
    void botExtrasStore
      .change((current) => ({
        ...current,
        teamInstructions: { ...current.teamInstructions, [projectId]: instructions },
      }))
      .catch(() => setFailed(true));
  }, [change, newId]);

  const names = (list: readonly string[]) => list.join(", ");
  const lines: string[] = [];
  if (change.type === "create_team" && change.members.length)
    lines.push(t("botExtras.setup.members", { names: names(change.members) }));
  if (change.type === "update_team") {
    if (change.name) lines.push(t("botExtras.setup.rename", { name: change.name }));
    if (change.addMembers?.length)
      lines.push(t("botExtras.setup.addMembers", { names: names(change.addMembers) }));
    if (change.removeMembers?.length)
      lines.push(t("botExtras.setup.removeMembers", { names: names(change.removeMembers) }));
  }
  if (change.type !== "delete_team" && change.instructions !== undefined)
    lines.push(`${t("botExtras.setup.teamInstructions")}\n${change.instructions}`);
  const titles = {
    create_team: "botExtras.setup.createTeam",
    update_team: "botExtras.setup.updateTeam",
    delete_team: "botExtras.setup.deleteTeam",
  } as const;
  let note: string | null = null;
  if (failed) note = t("botExtras.saveFailed");
  else if (plan.state === "done") note = t("botExtras.setup.done");
  else if (plan.state === "problem")
    note = t(`botExtras.setup.${plan.problem}`, { name: plan.name });
  return (
    <Card
      title={t(titles[change.type], {
        name: change.type === "create_team" ? change.name : change.team,
      })}
      lines={lines}
      reason={suggestion.reason}
      note={note}
      onApply={apply}
    />
  );
}

type SkillState =
  | { phase: "loading" | "unavailable" | "unknown" | "failed" }
  | { phase: "ready"; skill: BotKnowledgeSkillGrant };

const skillNamed = (skills: readonly BotKnowledgeSkillGrant[], wanted: string) => {
  const name = wanted.trim().toLocaleLowerCase();
  const found = skills.filter((skill) => skill.name.trim().toLocaleLowerCase() === name);
  return found.length === 1 ? found[0]! : null;
};

/** The computer holds skill switches, so this card reads and changes them there. */
function SkillCard({
  serverId,
  agentId,
  suggestion,
  change,
}: CardProps & { change: Extract<BotsSetupChange, { type: "set_skill" }> }) {
  const { t } = useTranslation();
  const [state, setState] = useState<SkillState>({ phase: "loading" });
  const [busy, setBusy] = useState(false);
  const read = useCallback(
    async (request?: { skillId: string; projectId?: string }) => {
      const client = getHostRuntimeStore().getClient(serverId);
      if (!client) return setState({ phase: "unavailable" });
      try {
        const result = await client.botKnowledge(
          request
            ? { action: "set_skill_grant", agentId, enabled: change.enabled, ...request }
            : { action: "list_skill_grants", agentId },
        );
        if (result.type !== "skill-grants") return setState({ phase: "unavailable" });
        const skill = skillNamed(result.skills, change.skill);
        setState(skill ? { phase: "ready", skill } : { phase: "unknown" });
      } catch {
        setState({ phase: request ? "failed" : "unavailable" });
      }
    },
    [serverId, agentId, change.enabled, change.skill],
  );
  useEffect(() => {
    void read();
  }, [read]);
  const apply = useCallback(() => {
    if (state.phase !== "ready") return;
    setBusy(true);
    const { id, projectId } = state.skill;
    void read({ skillId: id, ...(projectId ? { projectId } : {}) }).finally(() => setBusy(false));
  }, [read, state]);
  let note: string | null = null;
  if (state.phase === "unknown") note = t("botExtras.setup.unknownSkill", { name: change.skill });
  else if (state.phase === "unavailable") note = t("botExtras.setup.skillUnavailable");
  else if (state.phase === "failed") note = t("botExtras.saveFailed");
  else if (state.phase === "ready" && state.skill.enabled === change.enabled)
    note = t("botExtras.setup.done");
  return (
    <Card
      title={t(change.enabled ? "botExtras.setup.skillOn" : "botExtras.setup.skillOff", {
        name: change.skill,
      })}
      lines={[]}
      reason={suggestion.reason}
      note={note}
      onApply={apply}
      busy={busy || state.phase === "loading"}
    />
  );
}

function ModelCard({
  serverId,
  suggestion,
  change,
}: CardProps & { change: Extract<BotsSetupChange, { type: "set_new_bot_model" }> }) {
  const { t } = useTranslation();
  const { newBotModel } = useBotExtras();
  const [failed, setFailed] = useState(false);
  const { provider, model } = change;
  const name = useModelName(serverId, provider, model);
  const apply = useCallback(() => {
    void botExtrasStore
      .change((current) => ({ ...current, newBotModel: { serverId, provider, model } }))
      .catch(() => setFailed(true));
  }, [serverId, provider, model]);
  const chosen =
    newBotModel?.serverId === serverId &&
    newBotModel.provider === provider &&
    newBotModel.model === model;
  let note: string | null = null;
  if (failed) note = t("botExtras.saveFailed");
  else if (chosen) note = t("botExtras.setup.done");
  return (
    <Card
      title={t("botExtras.setup.newBotModel", { model: name })}
      lines={[]}
      reason={suggestion.reason}
      note={note}
      onApply={apply}
    />
  );
}

/**
 * A Bot's suggested change to teams, its skills or the model new Bots start with. Nothing changes
 * until the person presses Apply, and each suggestion is its own card.
 */
export function BotsSetupCard(props: CardProps) {
  const { change } = props.suggestion;
  if (change.type === "set_skill") return <SkillCard {...props} change={change} />;
  if (change.type === "set_new_bot_model") return <ModelCard {...props} change={change} />;
  return <TeamCard {...props} change={change} />;
}
