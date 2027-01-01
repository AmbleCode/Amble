import { useCallback, useMemo } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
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
  flat = false,
}: {
  dot: Dot;
  preferences: Pick<BotsRosterPreferencesState, "pinned" | "hidden" | "setPinned" | "setHidden">;
  capabilities: BotSettingsCapabilities;
  port: BotSettingsHostPort | undefined;
  onDuplicate(): void;
  /** The copy's name after a duplicate, so the row says what happened. */
  duplicateResult: string | null;
  /** On its own page the rows show in a card; elsewhere they open under one row. */
  flat?: boolean;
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
      message: [
        describePlan(reset.plan, t),
        t(
          "Chats are archived and stay in History. The Bot's notes, including ones you typed, and a record of the rest are kept in a reset folder on the computer. Routines, goals and permissions don't come back by themselves.",
        ),
        t("Files and pictures you sent in those chats are removed 5 days after they are archived."),
        t(
          "Kept: the Bot, its instructions, model, access, files, knowledge and learned skills, your sign-ins, what Amble knows about you, and every other Bot.",
        ),
      ].join("\n\n"),
      confirmLabel: t("Reset"),
      cancelLabel: t("Cancel"),
      destructive: true,
    }).then((confirmed) => {
      if (confirmed) reset.reset();
      return undefined;
    });
  }, [reset, dot.name, t]);

  const rows = [
    <SettingsRow
      key="pinned"
      label={t("Pinned")}
      hint={
        pinned ? t("At the top of your Bots list.") : t("Keep it at the top of your Bots list.")
      }
      testID="bot-settings-pinned"
    >
      <Switch accessibilityLabel={t("Pinned")} value={pinned} onValueChange={setPinned} />
    </SettingsRow>,
    <SettingsRow
      key="hidden"
      label={t("Hidden")}
      hint={hidden ? t("Under Hidden. Chats stay readable.") : t("Nothing is deleted.")}
      testID="bot-settings-hidden"
    >
      <Switch accessibilityLabel={t("Hidden")} value={hidden} onValueChange={setHidden} />
    </SettingsRow>,
    <SettingsRow
      key="duplicate"
      label={t("Duplicate")}
      hint={
        duplicateResult
          ? t("Created {{name}}. No grants, model or chats.", {
              name: duplicateResult,
            })
          : t("Grants and chats aren't copied.")
      }
      testID="bot-settings-duplicate"
    >
      <Button variant="outline" onPress={onDuplicate}>
        {t("Duplicate")}
      </Button>
    </SettingsRow>,
    reset ? (
      <SettingsRow
        key="reset"
        label={t("Reset")}
        hint={
          reset.done
            ? t("Done. This Bot starts fresh with you.")
            : (planText ??
              t("Archives your chats with it and clears its notes and scheduled work."))
        }
        error={reset.failure ?? undefined}
        layout="stacked"
        testID="bot-settings-reset"
      >
        <Button variant="outline" disabled={reset.pending} onPress={review}>
          {reset.plan ? t("Reset") : t("Review what it resets")}
        </Button>
        <ResetFolders paths={reset.savedTo} />
        {reset.plan?.conversationsKept ? (
          <Text style={settingsStyles.rowHint}>
            {t("{{count}} shared conversations are kept.", {
              count: reset.plan.conversationsKept,
            })}
          </Text>
        ) : null}
      </SettingsRow>
    ) : null,
  ];
  if (flat)
    return (
      <SettingsSection title={t("Manage")} testID="bot-settings-manage">
        <SettingsCard>{rows}</SettingsCard>
      </SettingsSection>
    );
  return (
    <SettingsDisclosureRow
      title={t("Manage")}
      description={summary || t("Pin, hide, duplicate or reset this Bot")}
      testID="bot-settings-manage"
    >
      {rows}
    </SettingsDisclosureRow>
  );
}

/** Where each computer keeps what a reset moved aside, selectable so it can be copied. */
function ResetFolders({ paths }: { paths: readonly string[] | undefined }) {
  const { t } = useTranslation();
  return paths?.map((path) => (
    <Text key={path} selectable style={settingsStyles.rowHint}>
      {t("What was moved aside, including notes, is in {{path}}", { path })}
    </Text>
  ));
}

function describePlan(
  plan: BotResetPlan,
  t: (key: string, values?: Record<string, unknown>) => string,
): string {
  const parts = (
    [
      [plan.conversations, "conversation", "conversations"],
      [plan.memories, "copied app memory", "copied app memories"],
      [plan.memoriesFormed, "note", "notes"],
      [plan.schedules, "routine", "routines"],
      [plan.goals, "goal", "goals"],
      [plan.checkIns, "check-in", "check-ins"],
      [plan.standingApprovals, "standing permission", "standing permissions"],
    ] as const
  )
    .filter(([count]) => count > 0)
    .map(([count, one, many]) => `${count} ${t(count === 1 ? one : many)}`);
  return parts.length
    ? t("This resets {{items}}.", { items: parts.join(", ") })
    : t("There is nothing of yours to reset.");
}
