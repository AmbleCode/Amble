import { useCallback, useMemo } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { Dot } from "../model";
import type {
  BotResetPlan,
  BotSettingsCapabilities,
  BotSettingsHostPort,
} from "./bot-settings-host";
import type { BotsRosterPreferencesState } from "./roster-preferences";

/** OpenBot's Manage card, on this device: pinned, hidden, duplicate, and reset where the host has it. */
export function BotManageSection({
  dot,
  preferences,
  capabilities,
  port,
  onDuplicate,
  duplicateResult,
}: {
  dot: Dot;
  preferences: Pick<BotsRosterPreferencesState, "pinned" | "hidden" | "setPinned" | "setHidden">;
  capabilities: BotSettingsCapabilities;
  port: BotSettingsHostPort | undefined;
  onDuplicate(): void;
  /** The copy's name after a duplicate, so the row says what happened. */
  duplicateResult: string | null;
}) {
  const { t } = useTranslation();
  const pinned = Boolean(preferences.pinned[dot.id]);
  const hidden = Boolean(preferences.hidden[dot.id]);
  const reset = capabilities.reset ? port?.reset : undefined;

  const planText = useMemo(
    () => (reset?.plan ? describePlan(reset.plan, t) : null),
    [reset?.plan, t],
  );
  const summary = [
    pinned ? t("Pinned") : null,
    hidden ? t("Hidden") : null,
    duplicateResult ? t("Duplicated") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const setPinned = useCallback(
    (value: boolean) => preferences.setPinned(dot.id, value),
    [preferences, dot.id],
  );
  const setHidden = useCallback(
    (value: boolean) => preferences.setHidden(dot.id, value),
    [preferences, dot.id],
  );

  const review = useCallback(() => {
    if (!reset) return;
    if (!reset.plan) {
      reset.loadPlan();
      return;
    }
    void confirmDialog({
      title: t("Reset {{name}}?", { name: dot.name.trim() || t("this bot") }),
      message: describePlan(reset.plan, t),
      confirmLabel: t("Delete and reset"),
      cancelLabel: t("Cancel"),
      destructive: true,
    }).then((confirmed) => {
      if (confirmed) reset.reset();
      return undefined;
    });
  }, [reset, dot.name, t]);

  return (
    <SettingsDisclosureRow
      title={t("Manage")}
      description={summary || t("Pin, hide, duplicate or reset this Bot")}
      testID="song-settings-manage"
    >
      <SettingsRow
        label={t("Pinned")}
        hint={
          pinned ? t("At the top of your Bots list.") : t("Keep it at the top of your Bots list.")
        }
        testID="song-settings-pinned"
      >
        <Switch accessibilityLabel={t("Pinned")} value={pinned} onValueChange={setPinned} />
      </SettingsRow>
      <SettingsRow
        label={t("Hidden")}
        hint={
          hidden
            ? t("Under Hidden on your Bots list. Its chats stay readable.")
            : t("Take it off your Bots list. Nothing is deleted.")
        }
        testID="song-settings-hidden"
      >
        <Switch accessibilityLabel={t("Hidden")} value={hidden} onValueChange={setHidden} />
      </SettingsRow>
      <SettingsRow
        label={t("Duplicate")}
        hint={
          duplicateResult
            ? t("Created {{name}}. It starts with no grants, model or chats.", {
                name: duplicateResult,
              })
            : t("Make your own copy. Its grants and conversations are not copied.")
        }
        testID="song-settings-duplicate"
      >
        <Button variant="outline" onPress={onDuplicate}>
          {t("Duplicate")}
        </Button>
      </SettingsRow>
      {reset ? (
        <SettingsRow
          label={t("Reset")}
          hint={planText ?? t("Delete your conversations with it and its scheduled work.")}
          error={reset.failure ?? undefined}
          layout="stacked"
          testID="song-settings-reset"
        >
          <Button variant="outline" disabled={reset.pending} onPress={review}>
            {reset.plan ? t("Delete and reset") : t("Review what it deletes")}
          </Button>
          {reset.plan?.conversationsKept ? (
            <Text style={settingsStyles.rowHint}>
              {t("{{count}} shared conversations are kept.", {
                count: reset.plan.conversationsKept,
              })}
            </Text>
          ) : null}
        </SettingsRow>
      ) : null}
    </SettingsDisclosureRow>
  );
}

function describePlan(
  plan: BotResetPlan,
  t: (key: string, values?: Record<string, unknown>) => string,
): string {
  const parts = (
    [
      [plan.conversations, "conversation", "conversations"],
      [plan.memories, "memory", "memories"],
      [plan.memoriesFormed, "memory it formed", "memories it formed"],
      [plan.schedules, "routine", "routines"],
      [plan.goals, "goal", "goals"],
      [plan.checkIns, "check-in", "check-ins"],
      [plan.standingApprovals, "standing permission", "standing permissions"],
    ] as const
  )
    .filter(([count]) => count > 0)
    .map(([count, one, many]) => `${count} ${t(count === 1 ? one : many)}`);
  return parts.length
    ? t("This deletes {{items}}.", { items: parts.join(", ") })
    : t("There is nothing of yours to delete.");
}
