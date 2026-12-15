// "Approved - choose where to save it": the existing destination step for a skill draft, in the
// card. Either an existing editable skill (digest and revision checked by the host) or a new
// project skill through the reviewed setup-import sheet. No skill file is written from here.
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  BotKnowledgeRequest,
  BotKnowledgeResult,
  BotKnowledgeSkill,
  BotLearningProposal,
} from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { botsSkillKey, createBotsSkillSelection } from "../knowledge/skill-selection";
import { useBotsKnowledgeText } from "../knowledge/strings";
import type { BotSuggestion } from "./model";
import { styles } from "./styles";

export interface BotsSkillPlacingProps {
  item: BotSuggestion;
  agentId: string;
  size: "sm" | "md";
  request(request: BotKnowledgeRequest): Promise<BotKnowledgeResult>;
  confirm(input: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
  }): Promise<boolean>;
  /** Opens the reviewed setup-import sheet for a new project skill. Absent when this host has none. */
  prepareNewSkill?(proposal: BotLearningProposal): Promise<void>;
  /** After the draft was applied. */
  onApplied(): void;
  disabled?: boolean;
}

export function BotsSkillPlacing({
  item,
  agentId,
  size,
  request,
  confirm,
  prepareNewSkill,
  onApplied,
  disabled,
}: BotsSkillPlacingProps) {
  const { t } = useTranslation();
  const k = useBotsKnowledgeText();
  const proposal = item.proposal;
  const [skills, setSkills] = useState<BotKnowledgeSkill[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selection = useMemo(
    () =>
      createBotsSkillSelection({
        canRead: () => true,
        read: async (chosen) => {
          const result = await request({
            action: "read_skill",
            agentId,
            skillId: chosen.id,
            ...(chosen.projectId ? { projectId: chosen.projectId } : {}),
          });
          return result.type === "skill" ? result.skill : null;
        },
      }),
    [agentId, request],
  );
  const {
    skill,
    key,
    busy: reading,
  } = useSyncExternalStore(selection.subscribe, selection.getSnapshot, selection.getSnapshot);
  const choose = useCallback(async () => {
    setError(null);
    try {
      const result = await request({ action: "list_skills", agentId });
      if (result.type === "skills") {
        selection.reset();
        setSkills(result.skills);
      }
    } catch {
      setError("BOT_KNOWLEDGE_UNAVAILABLE");
    }
  }, [agentId, request, selection]);
  const change = useCallback(
    (value: string) => {
      const chosen = skills?.find((entry) => botsSkillKey(entry) === value);
      if (chosen) void selection.select(chosen);
    },
    [skills, selection],
  );
  const apply = useCallback(async () => {
    if (!skill || !proposal) return;
    const ok = await confirm({
      title: t("Replace existing skill definition?"),
      message: skill.name,
      confirmLabel: t("Apply reviewed skill"),
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const result = await request({
        action: "apply_skill",
        agentId,
        proposalId: proposal.id,
        expectedDigest: proposal.digest,
        skillId: skill.id,
        expectedRevision: skill.revision,
        ...(skill.projectId ? { projectId: skill.projectId } : {}),
      });
      if (result.type === "proposal" && result.proposal.appliedSkill) onApplied();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "BOT_KNOWLEDGE_UNAVAILABLE");
    } finally {
      setBusy(false);
    }
  }, [skill, proposal, confirm, t, request, agentId, onApplied]);
  const openNew = useCallback(() => {
    if (!proposal || !prepareNewSkill) return;
    setError(null);
    void prepareNewSkill(proposal).catch(() => setError("BOT_KNOWLEDGE_UNAVAILABLE"));
  }, [proposal, prepareNewSkill]);
  const selectedDisplay = useMemo(
    () => ({ label: reading ? t("Reading skill…") : skill?.name || t("Choose a skill") }),
    [reading, skill?.name, t],
  );
  if (!proposal) return null;
  return (
    <View style={styles.body} testID="bot-suggestion-placing">
      <View style={styles.actions}>
        {prepareNewSkill && (
          <Button size={size} variant="outline" disabled={disabled || busy} onPress={openNew}>
            {t("Review new project skill")}
          </Button>
        )}
        {!skills && (
          <Button size={size} variant="outline" disabled={disabled || busy} onPress={choose}>
            {t("Existing skill")}
          </Button>
        )}
      </View>
      {skills && (
        <>
          <SelectField
            label={t("Existing skill")}
            value={key}
            disabled={disabled || busy || reading}
            selectedDisplay={selectedDisplay}
            placeholder={t("Choose a skill")}
            emptyText={k("suggestNoSkills")}
            options={skills.map((entry) => ({
              id: botsSkillKey(entry),
              value: botsSkillKey(entry),
              label: entry.name,
            }))}
            onChange={change}
          />
          {skill && (
            <View style={styles.actions}>
              <Button size={size} loading={busy} disabled={disabled} onPress={apply}>
                {t("Apply reviewed skill")}
              </Button>
            </View>
          )}
        </>
      )}
      {error && (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {k("suggestError", { code: error })}
        </Text>
      )}
    </View>
  );
}
