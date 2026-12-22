import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { botsMorningBriefResources } from "@/i18n/resources/bots-morning-brief";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { getDeviceTimeZone } from "@/utils/device-timezone";
import type { Dot, DotChat, DotsData } from "../model";
import { BotSettingsGroupTitle } from "../bot-settings-pane";
import { usePaneCardStyle } from "../settings/pane-rows";
import { timeLabel } from "../utility-pages/activity-model";
import {
  briefTimeOf,
  type CoveredBot,
  coveredBots,
  DEFAULT_BRIEF_TIME,
  findLooks,
  LOOK_CHOICES,
  onAgent,
  leftOutAfter,
  findMorningBrief,
  otherMorningBriefs,
  parseBriefTime,
} from "./model";
import { saveBrief, saveLooks } from "./save";

type T = ReturnType<typeof useTranslation>["t"];
const DEFAULTS: Record<string, string> = botsMorningBriefResources.en;
const tx = (t: T, key: string, values?: Record<string, unknown>) =>
  t(`botsMorningBrief.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values });

interface Props {
  serverId: string;
  agentId: string;
  /** False while the pane is hidden: nothing is read from the computer then. */
  active: boolean;
  chat: DotChat;
  dot: Dot;
  data: Pick<DotsData, "dots" | "chats">;
}

/** Nothing shows on a computer that would send the brief without the list of what is waiting. */
export function MorningBriefSection(props: Props) {
  const supported = useHostFeature(props.serverId, "botMorningBrief");
  return supported ? <MorningBrief {...props} /> : null;
}

/** This chat's brief and any on other chats, read again after each change. */
function useBriefs(
  source: {
    client: ReturnType<typeof useHostRuntimeClient>;
    connected: boolean;
    active: boolean;
    agentId: string;
    version: number;
  },
  onFailed: () => void,
) {
  const { client, connected, active, agentId, version } = source;
  const [saved, setSaved] = useState<ScheduleSummary | null | undefined>(undefined);
  const [others, setOthers] = useState<ScheduleSummary[]>([]);
  const [looks, setLooks] = useState<ScheduleSummary[]>([]);
  useEffect(() => {
    if (!active || !client || !connected) return undefined;
    let cancelled = false;
    void client
      .scheduleList()
      .then((result) => {
        if (result.error) throw new Error(result.error);
        if (!cancelled) {
          setSaved(findMorningBrief(result.schedules, agentId));
          setOthers(otherMorningBriefs(result.schedules, agentId));
          setLooks(findLooks(result.schedules));
        }
        return undefined;
      })
      .catch(() => {
        if (!cancelled) onFailed();
      });
    return () => {
      cancelled = true;
    };
  }, [active, agentId, client, connected, onFailed, version]);
  return { saved, others, looks };
}

function MorningBrief({ serverId, agentId, active, chat, dot, data }: Props) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<"errTime" | "errFailed" | null>(null);
  const failed = useCallback(() => setError("errFailed"), []);
  const source = { client, connected, active, agentId, version };
  const { saved, others, looks } = useBriefs(source, failed);
  const canLook = useHostFeature(serverId, "botChiefOfStaffLooks");
  const canCover = useHostFeature(serverId, "botChiefOfStaff");
  const [pending, setPending] = useState(false);
  const draft = useRef<string | null>(null);
  const cardStyle = usePaneCardStyle(styles.card, styles.plain);

  const on = saved?.status === "active";
  const time = (saved && briefTimeOf(saved.cadence)) ?? DEFAULT_BRIEF_TIME;

  /** One change at a time; the brief is read again afterwards, whatever happened. */
  const run = useCallback(async (write: () => Promise<unknown>) => {
    setPending(true);
    setError(null);
    try {
      await write();
      draft.current = null;
    } catch {
      setError("errFailed");
    } finally {
      setPending(false);
      setVersion((current) => current + 1);
    }
  }, []);
  const ready = !!client && connected && !pending;

  const save = useCallback(
    (next: boolean) => {
      if (!ready || saved === undefined) return;
      const typed = draft.current;
      const at = typed === null ? time : parseBriefTime(typed);
      if (!at) {
        setError("errTime");
        return;
      }
      void run(() =>
        saveBrief({
          client,
          agentId,
          chat,
          dot,
          saved,
          next,
          at,
          typed: typed !== null,
          held: canCover && next ? others : [],
          ownAgentIds: chatsOf(data, dot),
          looks: canLook ? looks : [],
        }),
      );
    },
    [agentId, canCover, canLook, chat, client, data, dot, looks, others, ready, run, saved, time],
  );

  const update = useCallback(
    (choice: { briefOutsideText?: boolean; briefLeftOut?: string[] }) => {
      if (!ready || !saved) return;
      void run(async () => {
        const updated = await client.scheduleUpdate({ id: saved.id, ...choice });
        if (updated.error) throw new Error(updated.error);
      });
    },
    [client, ready, run, saved],
  );
  const chooseOutsideText = useCallback(
    (next: boolean) => update({ briefOutsideText: next }),
    [update],
  );
  const cover = useCallback(
    (bot: CoveredBot, covered: boolean) =>
      update({ briefLeftOut: leftOutAfter(saved?.briefLeftOut ?? [], bot, covered) }),
    [saved, update],
  );
  const look = looks.find((entry) => onAgent(entry, agentId));
  const chooseLooks = useCallback(
    (expression: string | null) => {
      if (!ready) return;
      const cadence = expression
        ? { type: "cron" as const, expression, timezone: getDeviceTimeZone() }
        : null;
      void run(() => saveLooks({ client, agentId, own: look, cadence }));
    },
    [agentId, client, look, ready, run],
  );

  const toggle = useCallback((next: boolean) => save(next), [save]);
  const changeTime = useCallback((text: string) => {
    draft.current = text;
  }, []);
  const commitTime = useCallback(() => {
    if (draft.current !== null && draft.current.trim() !== time) save(on);
  }, [on, save, time]);

  return (
    <>
      <BotSettingsGroupTitle>{tx(t, "title")}</BotSettingsGroupTitle>
      <View style={cardStyle} testID="bot-morning-brief">
        <View style={styles.row}>
          <Text style={styles.hint}>{tx(t, "hint")}</Text>
          <Switch
            value={saved === undefined ? null : on}
            onValueChange={toggle}
            disabled={pending || !connected}
            accessibilityLabel={tx(t, "title")}
          />
        </View>
        {canCover && !on ? <HolderNote data={data} others={others} /> : null}
        {saved !== undefined ? (
          <Field label={tx(t, "time")}>
            <FormTextInput
              key={time}
              accessibilityLabel={tx(t, "time")}
              initialValue={time}
              onChangeText={changeTime}
              onBlur={commitTime}
              onSubmitEditing={commitTime}
              size="sm"
              editable={!pending}
              maxLength={5}
            />
          </Field>
        ) : null}
        {saved ? (
          <View style={styles.row}>
            <View style={styles.label}>
              <Text style={styles.name}>{tx(t, "outside")}</Text>
              <Text style={styles.note}>{tx(t, "outsideHint")}</Text>
            </View>
            <Switch
              value={saved.briefOutsideText === true}
              onValueChange={chooseOutsideText}
              disabled={pending || !connected}
              accessibilityLabel={tx(t, "outside")}
            />
          </View>
        ) : null}
        {on ? (
          <RoleDetails
            saved={saved}
            data={data}
            serverId={serverId}
            chiefDotId={dot.id}
            canCover={canCover}
            canLook={canLook}
            look={look}
            disabled={pending || !connected}
            onCover={cover}
            onLooks={chooseLooks}
          />
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {tx(t, error)}
          </Text>
        ) : null}
      </View>
    </>
  );
}

function LookChoices({
  look,
  disabled,
  onChoose,
}: {
  look: ScheduleSummary | undefined;
  disabled: boolean;
  onChoose(expression: string | null): void;
}) {
  const { t } = useTranslation();
  const cadence = look?.status === "active" ? look.cadence : null;
  const chosen = cadence?.type === "cron" ? cadence.expression : null;
  return (
    <>
      <Text style={styles.name}>{tx(t, "looks")}</Text>
      <View style={styles.choices}>
        <LookChoice
          label={tx(t, "lookOff")}
          expression={null}
          selected={!cadence}
          disabled={disabled}
          onChoose={onChoose}
        />
        {LOOK_CHOICES.map((choice) => (
          <LookChoice
            key={choice.key}
            label={tx(t, choice.key)}
            expression={choice.cron}
            selected={chosen === choice.cron}
            disabled={disabled}
            onChoose={onChoose}
          />
        ))}
      </View>
    </>
  );
}

function LookChoice({
  label,
  expression,
  selected,
  disabled,
  onChoose,
}: {
  label: string;
  expression: string | null;
  selected: boolean;
  disabled: boolean;
  onChoose(expression: string | null): void;
}) {
  const press = useCallback(() => onChoose(expression), [expression, onChoose]);
  const state = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      variant={selected ? "secondary" : "ghost"}
      size="sm"
      disabled={disabled}
      accessibilityState={state}
      onPress={press}
    >
      {label}
    </Button>
  );
}

function NextRun({ schedule }: { schedule: ScheduleSummary | null | undefined }) {
  const { t } = useTranslation();
  if (!schedule?.nextRunAt) return null;
  return <Text style={styles.hint}>{tx(t, "next", { when: timeLabel(schedule.nextRunAt) })}</Text>;
}

/** What the role adds while it is on: who it covers, how often it looks and the next run. */
function RoleDetails({
  saved,
  data,
  serverId,
  chiefDotId,
  canCover,
  canLook,
  look,
  disabled,
  onCover,
  onLooks,
}: {
  saved: ScheduleSummary;
  data: Props["data"];
  serverId: string;
  chiefDotId: string;
  canCover: boolean;
  canLook: boolean;
  look: ScheduleSummary | undefined;
  disabled: boolean;
  onCover(bot: CoveredBot, covered: boolean): void;
  onLooks(expression: string | null): void;
}) {
  return (
    <>
      {canCover ? (
        <CoveredBots
          data={data}
          serverId={serverId}
          chiefDotId={chiefDotId}
          leftOut={saved.briefLeftOut}
          disabled={disabled}
          onChange={onCover}
        />
      ) : null}
      {canLook ? <LookChoices look={look} disabled={disabled} onChoose={onLooks} /> : null}
      <NextRun schedule={saved} />
    </>
  );
}

function HolderNote({ data, others }: { data: Props["data"]; others: readonly ScheduleSummary[] }) {
  const { t } = useTranslation();
  const name = holderName(data, others);
  return name ? <Text style={styles.note}>{tx(t, "moves", { name })}</Text> : null;
}

function CoveredBots({
  data,
  serverId,
  chiefDotId,
  leftOut,
  disabled,
  onChange,
}: {
  data: Props["data"];
  serverId: string;
  chiefDotId: string;
  leftOut: readonly string[] | undefined;
  disabled: boolean;
  onChange(bot: CoveredBot, covered: boolean): void;
}) {
  const { t } = useTranslation();
  const bots = coveredBots(data, serverId, chiefDotId, leftOut ?? []);
  if (!bots.length) return null;
  return (
    <>
      <Text style={styles.name}>{tx(t, "covers")}</Text>
      {bots.map((bot) => (
        <CoveredRow key={bot.id} bot={bot} disabled={disabled} onChange={onChange} />
      ))}
    </>
  );
}

function CoveredRow({
  bot,
  disabled,
  onChange,
}: {
  bot: CoveredBot;
  disabled: boolean;
  onChange(bot: CoveredBot, covered: boolean): void;
}) {
  const change = useCallback((next: boolean) => onChange(bot, next), [bot, onChange]);
  return (
    <View style={styles.row}>
      <Text style={styles.hint} numberOfLines={1}>
        {bot.name}
      </Text>
      <Switch
        value={bot.covered}
        onValueChange={change}
        disabled={disabled}
        accessibilityLabel={bot.name}
      />
    </View>
  );
}

const chatsOf = (data: Props["data"], dot: Dot) =>
  data.chats.flatMap((entry) => (entry.dotId === dot.id && entry.agentId ? [entry.agentId] : []));

/** The Bot that holds the brief now, or null when none does. */
function holderName(data: Props["data"], others: readonly ScheduleSummary[]): string | null {
  const target = others.find((entry) => entry.status === "active")?.target;
  if (target?.type !== "agent") return null;
  const chat = data.chats.find((entry) => entry.agentId === target.agentId);
  return data.dots.find((entry) => entry.id === chat?.dotId)?.name ?? null;
}

const styles = StyleSheet.create((theme) => ({
  card: { gap: theme.spacing[2], padding: theme.spacing[3] },
  plain: { gap: theme.spacing[2] },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  hint: { flex: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[1] },
  label: { flex: 1, gap: theme.spacing[1] },
  name: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
