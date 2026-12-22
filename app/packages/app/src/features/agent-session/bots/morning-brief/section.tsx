import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { botsMorningBriefResources } from "@/i18n/resources/bots-morning-brief";
import { useHostFeature } from "@/runtime/host-features";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
} from "@/runtime/host-runtime";
import { getDeviceTimeZone } from "@/utils/device-timezone";
import { prepareBotsSchedule } from "../amble-workflows/schedule-enrollment";
import { botsConversationTarget, validateBotsConversationTarget } from "../amble-workflows/target";
import type { Dot, DotChat } from "../model";
import { BotSettingsGroupTitle } from "../bot-settings-pane";
import { usePaneCardStyle } from "../settings/pane-rows";
import { timeLabel } from "../utility-pages/activity-model";
import {
  briefCron,
  briefTimeOf,
  DEFAULT_BRIEF_TIME,
  findMorningBrief,
  MORNING_BRIEF_NAME,
  MORNING_BRIEF_PROMPT,
  parseBriefTime,
} from "./model";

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
}

/** Nothing shows on a computer that would send the brief without the list of what is waiting. */
export function MorningBriefSection(props: Props) {
  const supported = useHostFeature(props.serverId, "botMorningBrief");
  return supported ? <MorningBrief {...props} /> : null;
}

function MorningBrief({ serverId, agentId, active, chat, dot }: Props) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const [saved, setSaved] = useState<ScheduleSummary | null | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<"errTime" | "errFailed" | null>(null);
  const [version, setVersion] = useState(0);
  const draft = useRef<string | null>(null);
  const cardStyle = usePaneCardStyle(styles.card, styles.plain);

  useEffect(() => {
    if (!active || !client || !connected) return undefined;
    let cancelled = false;
    void client
      .scheduleList()
      .then((result) => {
        if (result.error) throw new Error(result.error);
        if (!cancelled) setSaved(findMorningBrief(result.schedules, agentId));
        return undefined;
      })
      .catch(() => {
        if (!cancelled) setError("errFailed");
      });
    return () => {
      cancelled = true;
    };
  }, [active, agentId, client, connected, version]);

  const on = saved?.status === "active";
  const time = (saved && briefTimeOf(saved.cadence)) ?? DEFAULT_BRIEF_TIME;

  /** `next` is the switch position the person asked for, or the current one for a new time. */
  const save = useCallback(
    async (next: boolean) => {
      if (!client || !connected || pending || saved === undefined) return;
      const typed = draft.current;
      const at = typed === null ? time : parseBriefTime(typed);
      if (!at) {
        setError("errTime");
        return;
      }
      setPending(true);
      setError(null);
      try {
        const cadence = {
          type: "cron" as const,
          expression: briefCron(at),
          timezone: getDeviceTimeZone(),
        };
        if (next) {
          const target = botsConversationTarget(chat, dot);
          if (!target) throw new Error("BOT_WORKFLOW_TARGET_CHANGED");
          const runtime = getHostRuntimeStore();
          const validated = await validateBotsConversationTarget(target, {
            getClient: (id) => runtime.getClient(id),
            isConnected: (id) => isHostRuntimeConnected(runtime.getSnapshot(id)),
            isCurrent: () => true,
          });
          await prepareBotsSchedule(target, { validate: async () => validated });
        }
        if (!saved) {
          if (!next) return;
          const created = await client.scheduleCreate({
            name: MORNING_BRIEF_NAME,
            prompt: MORNING_BRIEF_PROMPT,
            taskMode: "ask",
            cadence,
            target: { type: "agent", agentId },
          });
          if (created.error) throw new Error(created.error);
        } else {
          // A time typed over a cadence edited elsewhere replaces it; the switch alone keeps it.
          if (typed !== null) {
            const updated = await client.scheduleUpdate({ id: saved.id, cadence });
            if (updated.error) throw new Error(updated.error);
          }
          if (next !== on) {
            const toggled = next
              ? await client.scheduleResume({ id: saved.id })
              : await client.schedulePause({ id: saved.id });
            if (toggled.error) throw new Error(toggled.error);
          }
        }
        draft.current = null;
      } catch {
        setError("errFailed");
      } finally {
        setPending(false);
        setVersion((current) => current + 1);
      }
    },
    [agentId, chat, client, connected, dot, on, pending, saved, time],
  );

  const chooseOutsideText = useCallback(
    async (next: boolean) => {
      if (!client || !connected || pending || !saved) return;
      setPending(true);
      setError(null);
      try {
        const updated = await client.scheduleUpdate({ id: saved.id, briefOutsideText: next });
        if (updated.error) throw new Error(updated.error);
      } catch {
        setError("errFailed");
      } finally {
        setPending(false);
        setVersion((current) => current + 1);
      }
    },
    [client, connected, pending, saved],
  );

  const toggle = useCallback((next: boolean) => void save(next), [save]);
  const changeTime = useCallback((text: string) => {
    draft.current = text;
  }, []);
  const commitTime = useCallback(() => {
    if (draft.current !== null && draft.current.trim() !== time) void save(on);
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
        {on && saved?.nextRunAt ? (
          <Text style={styles.hint}>{tx(t, "next", { when: timeLabel(saved.nextRunAt) })}</Text>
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

const styles = StyleSheet.create((theme) => ({
  card: { gap: theme.spacing[2], padding: theme.spacing[3] },
  plain: { gap: theme.spacing[2] },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  hint: { flex: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  label: { flex: 1, gap: theme.spacing[1] },
  name: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
