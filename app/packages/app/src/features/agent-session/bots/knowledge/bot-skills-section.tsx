// The Bot's skills: one list, with what can be done to a skill on the skill itself. Every change is
// an existing request to the computer that holds the conversation, which checks it as before.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import Pencil from "lucide-react-native/icons/pencil";
import Plus from "lucide-react-native/icons/plus";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import Trash2 from "lucide-react-native/icons/trash-2";
import X from "lucide-react-native/icons/x";
import type { BotKnowledgeRequest } from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { IconButton } from "../kit/components/icon-button";
import type { Dot, DotChat } from "../model";
import {
  botSkillSources,
  readBotSkills,
  type BotSkill,
  type BotSkillChoice,
  type BotSkillsPorts,
  type BotSkillsReading,
} from "./bot-skills";
import { botsKnowledgeError, type BotsKnowledgeTarget } from "./model";
import { SpaceAccessNotice } from "./space-access-notice";
import type { BotsSpaceAccessPorts } from "./space-access";
import { useBotsKnowledgeText, type BotsKnowledgeText } from "./strings";
import { MutedSpinner } from "./muted-spinner";
import { styles } from "./styles";

interface Confirmation {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
}

export type BotSkillsSectionPorts = BotSkillsPorts & {
  computerName?(serverId: string): string | undefined;
  confirm(input: Confirmation): Promise<boolean>;
  spaceAccess?: BotsSpaceAccessPorts;
};

/** Makes one change, after the Owner's yes where it names a confirmation. */
type Change = (send: () => Promise<unknown>, confirmation?: Confirmation) => Promise<void>;

/** Reads again when the conversations to ask change, when `revision` moves, or when asked. */
function useBotSkills(
  bot: Dot,
  chats: readonly DotChat[],
  ports: BotSkillsSectionPorts,
  active: boolean,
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
  }, [active, bot.id, sources, asked]);
  const refresh = useCallback(() => setAsked((count) => count + 1), []);
  return { reading, busy, refresh };
}

export function BotSkillsSection({
  bot,
  chats,
  ports,
  active,
  renderDetails,
  onAccessChanged,
}: {
  bot: Dot;
  chats: readonly DotChat[];
  ports: BotSkillsSectionPorts;
  active: boolean;
  /** What opens under a proposed or published skill. */
  renderDetails(skill: BotSkill, changed: () => void): ReactNode;
  onAccessChanged?(): void;
}) {
  const k = useBotsKnowledgeText();
  const { reading, busy, refresh } = useBotSkills(bot, chats, ports, active);
  const [adding, setAdding] = useState(false);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(ports);
  latest.current = ports;
  const change = useCallback<Change>(
    async (send, confirmation) => {
      if (confirmation && !(await latest.current.confirm(confirmation))) return;
      setChanging(true);
      setError(null);
      try {
        await send();
      } catch (failure) {
        setError(k("skillActionFailed", { code: botsKnowledgeError(failure) }));
      } finally {
        setChanging(false);
        refresh();
      }
    },
    [k, refresh],
  );
  const granted = useCallback(() => {
    refresh();
    onAccessChanged?.();
  }, [refresh, onAccessChanged]);
  const toggleAdding = useCallback(() => setAdding((open) => !open), []);
  const name = bot.name.trim();
  const computers = (reading?.unread ?? [])
    .map((serverId) => ports.computerName?.(serverId) ?? k("computerSaved"))
    .join(", ");
  const empty = reading && !reading.skills.length && !computers && (
    <View style={styles.record} testID="bot-skills-empty">
      <Text style={styles.text}>{emptyTitle(reading, k)}</Text>
      <Text style={styles.muted}>{emptyHint(reading, name, k)}</Text>
    </View>
  );
  return (
    <View style={styles.section} testID="bot-skills">
      <View style={styles.headerRow}>
        <Text style={styles.headerText}>{k("skillsHint", { bot: name })}</Text>
        <IconButton
          icon={Plus}
          label={k("skillAdd")}
          onPress={toggleAdding}
          disabled={!reading || reading.refused}
          testID="bot-skill-add"
        />
        <IconButton icon={RefreshCw} label={k("skillsRefresh")} onPress={refresh} disabled={busy} />
      </View>
      {!!error && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      {adding && reading && (
        <View style={styles.record} testID="bot-skill-choices">
          {!reading.available.length && <Text style={styles.muted}>{k("skillAddNone")}</Text>}
          {reading.available.map((choice) => (
            <Choice
              key={choice.key}
              choice={choice}
              bot={name}
              ports={ports}
              disabled={changing}
              change={change}
            />
          ))}
        </View>
      )}
      {!reading && (
        <View style={styles.row}>
          <MutedSpinner />
          <Text style={styles.muted}>{k("skillsReading")}</Text>
        </View>
      )}
      {reading?.skills.map((skill) => (
        <SkillRow
          key={skill.key}
          skill={skill}
          bot={name}
          computer={computerOf(reading, skill, ports)}
          ports={ports}
          disabled={changing}
          change={change}
          refresh={refresh}
          renderDetails={renderDetails}
        />
      ))}
      {reading?.refused && reading.refusedTarget && ports.spaceAccess ? (
        <SpaceAccessNotice
          target={reading.refusedTarget}
          botName={name}
          access={ports.spaceAccess}
          confirm={ports.confirm}
          onGranted={granted}
        >
          {empty}
        </SpaceAccessNotice>
      ) : (
        empty
      )}
      {!!computers && (
        <Text style={styles.muted} accessibilityRole="alert" testID="bot-skills-unread">
          {k("skillsUnread", { computer: computers })}
        </Text>
      )}
    </View>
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
  if (skill.state === "pending") return k("skillPending");
  if (skill.state === "approved") return k("skillNotInUse");
  return skill.triggers?.length ? k("skillTriggers", { words: skill.triggers.join(", ") }) : null;
}

/** An installed skill's switch for this Bot, in the conversation the skill is read through. */
function grantRequest(
  target: BotsKnowledgeTarget,
  skillId: string,
  projectId: string | undefined,
  enabled: boolean,
): BotKnowledgeRequest {
  return {
    action: "set_skill_grant",
    agentId: target.agentId,
    skillId,
    ...(projectId ? { projectId } : {}),
    enabled,
  };
}

function Choice({
  choice,
  bot,
  ports,
  disabled,
  change,
}: {
  choice: BotSkillChoice;
  bot: string;
  ports: BotSkillsSectionPorts;
  disabled: boolean;
  change: Change;
}) {
  const k = useBotsKnowledgeText();
  const add = useCallback(() => {
    void change(
      () =>
        ports.request(
          choice.serverId,
          grantRequest(choice.target, choice.skillId, choice.projectId, true),
        ),
      {
        title: k("skillAddTitle", { skill: choice.name }),
        message: k("skillAddMessage", { bot }),
        confirmLabel: k("skillAdd"),
      },
    );
  }, [change, ports, choice, bot, k]);
  return (
    <View style={styles.headerRow}>
      <Text style={styles.headerText}>{choice.name}</Text>
      <IconButton
        icon={Plus}
        label={`${k("skillAdd")}: ${choice.name}`}
        onPress={add}
        disabled={disabled}
      />
    </View>
  );
}

interface RowProps {
  skill: BotSkill;
  bot: string;
  ports: BotSkillsSectionPorts;
  disabled: boolean;
  change: Change;
}

function SkillRow({
  computer,
  refresh,
  renderDetails,
  ...row
}: RowProps & {
  computer?: string;
  refresh(): void;
  renderDetails(skill: BotSkill, changed: () => void): ReactNode;
}) {
  const { skill, disabled } = row;
  const k = useBotsKnowledgeText();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const edit = useCallback(() => setEditing((value) => !value), []);
  const stopEditing = useCallback(() => setEditing(false), []);
  const note = skillNote(skill, k);
  const installed = skill.state === "on" || skill.state === "changed";
  const label = (action: string) => `${action}: ${skill.name}`;
  return (
    <View style={styles.record} testID="bot-skill">
      <View style={styles.headerRow}>
        <Text selectable style={styles.title}>
          {skill.name}
        </Text>
        {skill.state === "pending" && <Decide {...row} />}
        {skill.state === "changed" && <Accept {...row} />}
        {skill.state === "on" && (
          <IconButton
            icon={Pencil}
            label={label(k("skillEdit"))}
            onPress={edit}
            disabled={disabled}
          />
        )}
        {!installed && (
          <IconButton
            icon={open ? ChevronUp : ChevronDown}
            label={label(k(skill.state === "approved" ? "skillUse" : "skillDetails"))}
            onPress={toggle}
          />
        )}
        {(installed || skill.state === "published") && <Remove {...row} />}
      </View>
      <View style={styles.row}>
        <StatusBadge
          label={k(skill.learned ? "skillLearned" : "skillInstalled")}
          variant={skill.state === "approved" || skill.state === "pending" ? "muted" : "success"}
        />
        {!!skill.projectId && <StatusBadge label={k("skillProject")} variant="muted" />}
        {!!computer && <StatusBadge label={computer} variant="muted" />}
      </View>
      {!!note && <Text style={styles.muted}>{note}</Text>}
      {editing && <Triggers {...row} done={stopEditing} />}
      {open && renderDetails(skill, refresh)}
    </View>
  );
}

function Decide({ skill, ports, disabled, change }: RowProps) {
  const { t } = useTranslation();
  const k = useBotsKnowledgeText();
  const decide = useCallback(
    (decision: "approve" | "decline") => {
      const { proposalId, digest, target } = skill;
      if (!proposalId || !digest) return;
      void change(
        () =>
          ports.request(skill.serverId, {
            action: "decide_proposal",
            agentId: target.agentId,
            proposalId,
            expectedDigest: digest,
            decision,
          }),
        decision === "approve"
          ? {
              title: t("Approve skill draft?"),
              message: k("approveSkillConsequence"),
              confirmLabel: t("Approve draft"),
            }
          : undefined,
      );
    },
    [skill, ports, change, t, k],
  );
  const approve = useCallback(() => decide("approve"), [decide]);
  const decline = useCallback(() => decide("decline"), [decide]);
  return (
    <>
      <IconButton
        icon={Check}
        label={`${k("proposalApprove")}: ${skill.name}`}
        onPress={approve}
        disabled={disabled}
      />
      <IconButton
        icon={X}
        label={`${k("proposalReject")}: ${skill.name}`}
        onPress={decline}
        disabled={disabled}
      />
    </>
  );
}

/** An installed skill whose text changed is left out until it is switched on again. */
function Accept({ skill, bot, ports, disabled, change }: RowProps) {
  const k = useBotsKnowledgeText();
  const accept = useCallback(() => {
    const { skillId, projectId, target } = skill;
    if (!skillId) return;
    void change(
      () => ports.request(skill.serverId, grantRequest(target, skillId, projectId, true)),
      {
        title: k("skillAddTitle", { skill: skill.name }),
        message: k("skillAddMessage", { bot }),
        confirmLabel: k("skillAccept"),
      },
    );
  }, [skill, bot, ports, change, k]);
  return (
    <IconButton
      icon={Check}
      label={`${k("skillAccept")}: ${skill.name}`}
      onPress={accept}
      disabled={disabled}
    />
  );
}

/** Switches an installed skill off for the Bot, or withdraws a published one. */
function Remove({ skill, bot, ports, disabled, change }: RowProps) {
  const k = useBotsKnowledgeText();
  const remove = useCallback(() => {
    const { skillId, projectId, digest, target } = skill;
    if (!skillId) return;
    const published = skill.state === "published";
    void change(
      async () => {
        if (!published)
          return ports.request(skill.serverId, grantRequest(target, skillId, projectId, false));
        if (!digest) return undefined;
        return ports.learning?.request(skill.serverId, {
          action: "withdraw",
          agentId: target.agentId,
          skillId,
          expectedDigest: digest,
        });
      },
      {
        title: k("skillRemoveTitle", { skill: skill.name }),
        message: k(published ? "skillWithdrawMessage" : "skillRemoveMessage", { bot }),
        confirmLabel: k("skillRemove"),
        destructive: true,
      },
    );
  }, [skill, bot, ports, change, k]);
  return (
    <IconButton
      icon={Trash2}
      label={`${k("skillRemove")}: ${skill.name}`}
      onPress={remove}
      disabled={disabled}
    />
  );
}

/** The words that offer an installed skill on a chat's first message. */
function Triggers({ skill, ports, disabled, change, done }: RowProps & { done(): void }) {
  const k = useBotsKnowledgeText();
  const [words, setWords] = useState(skill.triggers?.join(", ") ?? "");
  const save = useCallback(async () => {
    const { skillId, projectId, target } = skill;
    if (!skillId) return;
    const triggers = words
      .split(",")
      .map((word) => word.trim())
      .filter(Boolean);
    await change(() =>
      ports.request(skill.serverId, {
        action: "set_skill_triggers",
        agentId: target.agentId,
        skillId,
        ...(projectId ? { projectId } : {}),
        triggers,
      }),
    );
    done();
  }, [skill, words, ports, change, done]);
  return (
    <View style={styles.section}>
      <Text style={styles.muted}>{k("skillTriggersHint")}</Text>
      <FormTextInput
        accessibilityLabel={k("skillTriggersLabel")}
        initialValue={words}
        onChangeText={setWords}
        maxLength={1600}
      />
      <View style={styles.actions}>
        <Button size="sm" disabled={disabled} onPress={save}>
          {k("skillSave")}
        </Button>
      </View>
    </View>
  );
}
