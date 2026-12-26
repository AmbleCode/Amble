// The Bot's skill list at the top of Skills & learning. It belongs to the Bot, not to the
// conversation picked below it.
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import type { Dot, DotChat } from "../model";
import {
  botSkillSources,
  readBotSkills,
  type BotSkill,
  type BotSkillsPorts,
  type BotSkillsReading,
} from "./bot-skills";
import { useBotsKnowledgeText, type BotsKnowledgeText } from "./strings";
import { MutedSpinner } from "./muted-spinner";
import { styles } from "./styles";

export type BotSkillsSectionPorts = BotSkillsPorts & {
  computerName?(serverId: string): string | undefined;
};

/** Reads again when the conversations to ask change, when `revision` moves, or when asked. */
function useBotSkills(
  bot: Dot,
  chats: readonly DotChat[],
  ports: BotSkillsSectionPorts,
  active: boolean,
  revision: number,
) {
  const [reading, setReading] = useState<BotSkillsReading | null>(null);
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(0);
  const latest = useRef({ chats, ports });
  latest.current = { chats, ports };
  // A computer that connects while the sheet is open is read then.
  const sources = JSON.stringify(
    botSkillSources(chats, bot.id).map((source) => [source, ports.supports(source.serverId)]),
  );
  useEffect(() => {
    if (!active) return;
    let current = true;
    setBusy(true);
    const read = async () => {
      const next = await readBotSkills(latest.current.chats, bot.id, latest.current.ports);
      if (!current) return;
      setReading(next);
      setBusy(false);
    };
    void read();
    return () => {
      current = false;
    };
  }, [active, bot.id, sources, revision, asked]);
  const refresh = useCallback(() => setAsked((count) => count + 1), []);
  return { reading, busy, refresh };
}

export function BotSkillsSection({
  bot,
  chats,
  ports,
  active,
  revision,
}: {
  bot: Dot;
  chats: readonly DotChat[];
  ports: BotSkillsSectionPorts;
  active: boolean;
  revision: number;
}) {
  const k = useBotsKnowledgeText();
  const { reading, busy, refresh } = useBotSkills(bot, chats, ports, active, revision);
  const name = bot.name.trim();
  const computers = (reading?.unread ?? [])
    .map((serverId) => ports.computerName?.(serverId) ?? k("computerSaved"))
    .join(", ");
  return (
    <SettingsSection
      title={k("skillsHeading")}
      info={k("skillsHint", { bot: name })}
      testID="bot-skills"
    >
      <View style={styles.section}>
        {!reading && (
          <View style={styles.row}>
            <MutedSpinner />
            <Text style={styles.muted}>{k("skillsReading")}</Text>
          </View>
        )}
        {reading?.skills.map((skill) => (
          <SkillRow key={skill.key} skill={skill} computer={computerOf(reading, skill, ports)} />
        ))}
        {reading && !reading.skills.length && !computers && (
          <View style={styles.record} testID="bot-skills-empty">
            <Text style={styles.text}>{emptyTitle(reading, k)}</Text>
            <Text style={styles.muted}>{emptyHint(reading, name, k)}</Text>
          </View>
        )}
        {!!computers && (
          <Text style={styles.muted} accessibilityRole="alert" testID="bot-skills-unread">
            {k("skillsUnread", { computer: computers })}
          </Text>
        )}
        <View style={styles.actions}>
          <Button size="sm" variant="ghost" leftIcon={RefreshCw} disabled={busy} onPress={refresh}>
            {k("skillsRefresh")}
          </Button>
        </View>
      </View>
    </SettingsSection>
  );
}

/** Named only when the list spans more than one computer. */
function computerOf(reading: BotSkillsReading, skill: BotSkill, ports: BotSkillsSectionPorts) {
  return new Set(reading.skills.map((row) => row.serverId)).size > 1
    ? ports.computerName?.(skill.serverId)
    : undefined;
}

function emptyTitle(reading: BotSkillsReading, k: BotsKnowledgeText) {
  return k(reading.refused ? "skillsNoAccess" : "skillsNone");
}

function emptyHint(reading: BotSkillsReading, bot: string, k: BotsKnowledgeText) {
  if (!reading.started) return k("skillsNotStarted", { bot });
  if (reading.refused) return k("skillsNoAccessHint", { bot });
  return k("skillsNoneHint", { bot });
}

function skillNote(skill: BotSkill, k: BotsKnowledgeText) {
  if (skill.state === "changed") return k("skillChanged");
  if (skill.state === "published") return k("skillPublished");
  if (skill.state === "approved") return k("skillNotInUse");
  return skill.triggers?.length ? k("skillTriggers", { words: skill.triggers.join(", ") }) : null;
}

function SkillRow({ skill, computer }: { skill: BotSkill; computer?: string }) {
  const k = useBotsKnowledgeText();
  const note = skillNote(skill, k);
  return (
    <View style={styles.record} testID="bot-skill">
      <Text selectable style={styles.text}>
        {skill.name}
      </Text>
      <View style={styles.row}>
        <StatusBadge
          label={k(skill.learned ? "skillLearned" : "skillInstalled")}
          variant={skill.state === "approved" ? "muted" : "success"}
        />
        {!!skill.projectId && <StatusBadge label={k("skillProject")} variant="muted" />}
        {!!computer && <StatusBadge label={computer} variant="muted" />}
      </View>
      {!!note && <Text style={styles.muted}>{note}</Text>}
    </View>
  );
}
