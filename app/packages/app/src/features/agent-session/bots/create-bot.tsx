import { useHostOutdatedFor } from "@/features/host-presence/update-notices";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { useIsCompactFormFactor } from "@/constants/layout";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { BotLookPicker } from "./bot-look-picker";
import { Switch } from "@/components/ui/switch";
import { SONG_CAPABILITIES, type Dot, type BotsCapabilityPolicy } from "./model";
import type { SongRunSchedule } from "@getpaseo/protocol/song-creation";
import { useHostFeature } from "@/runtime/host-features";
import { DEFAULT_RUN_SCHEDULE, RunScheduleField } from "./run-schedule";

const capabilityLabels = {
  research: "Public research",
  memory: "Memories",
  connectedApps: "Connected apps",
  learning: "Learning proposals",
} as const;

export interface CreateBotSpace {
  id: string;
  name: string;
}

export type CreateBotValues = Pick<Dot, "name" | "instructions"> &
  Partial<Pick<Dot, "computerBinding" | "mascot" | "spaceId" | "policy">> & {
    /** Present only when the chosen computer can create it. */
    runSchedule?: SongRunSchedule;
  };

export interface CreateBotHost {
  serverId: string;
  label: string;
  available?: boolean;
}

/**
 * The quick first step: a name and the computer that hosts the bot. What it should do, Space,
 * model and capabilities keep their existing owners and sit under Advanced or in bot settings.
 */
export function CreateBotSheet({
  visible,
  onClose,
  create,
  hosts,
  spaces,
  defaultPolicy,
}: {
  visible: boolean;
  onClose(): void;
  create(initial: CreateBotValues): void;
  hosts?: readonly CreateBotHost[];
  spaces?: readonly CreateBotSpace[];
  /** The Bots-wide defaults a new bot starts with. */
  defaultPolicy?: BotsCapabilityPolicy;
}) {
  const { t } = useTranslation();
  // Focusing inside the opening phone sheet scrolls the whole page and cuts the sheet off.
  const compact = useIsCompactFormFactor();
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [serverId, setServerId] = useState("");
  const [spaceId, setSpaceId] = useState("");
  const [policy, setPolicy] = useState<BotsCapabilityPolicy>(
    () =>
      defaultPolicy ?? { research: false, memory: false, connectedApps: false, learning: false },
  );
  const [mascot, setMascot] = useState<string | undefined>(undefined);
  const [runSchedule, setRunSchedule] = useState<SongRunSchedule>(DEFAULT_RUN_SCHEDULE);
  const [scheduleProblem, setScheduleProblem] = useState<string | null>(null);
  // Reopening the sheet starts a fresh Bot instead of showing the last cancelled attempt.
  const defaultPolicyRef = useRef(defaultPolicy);
  defaultPolicyRef.current = defaultPolicy;
  const wasVisible = useRef(false);
  useEffect(() => {
    if (visible && !wasVisible.current) {
      setName("");
      setInstructions("");
      setServerId("");
      setSpaceId("");
      setPolicy(
        defaultPolicyRef.current ?? {
          research: false,
          memory: false,
          connectedApps: false,
          learning: false,
        },
      );
      setMascot(undefined);
      setRunSchedule(DEFAULT_RUN_SCHEDULE);
      setScheduleProblem(null);
    }
    wasVisible.current = visible;
  }, [visible]);
  const canSchedule = useHostFeature(serverId, "songChatCreation") === true;
  const scheduleNeedsUpdate = useHostOutdatedFor(serverId, "songChatCreation", "daemon.manage");
  const canCreate = name.trim().length > 0 && !(canSchedule && scheduleProblem);
  const options = useMemo(
    () =>
      (hosts ?? []).map((host) => ({
        id: host.serverId,
        value: host.serverId,
        label: host.label,
      })),
    [hosts],
  );
  const spaceOptions = useMemo(
    () => [
      { id: "none", value: "", label: t("No Space") },
      ...(spaces ?? []).map((space) => ({
        id: space.id,
        value: space.id,
        label: space.name || t("Unnamed Space"),
      })),
    ],
    [spaces, t],
  );
  const selectedSpace = spaceOptions.find((option) => option.value === spaceId);
  const selectedHost = hosts?.find((host) => host.serverId === serverId);
  const selectedSpaceDisplay = useMemo(
    () => (selectedSpace ? { label: selectedSpace.label } : null),
    [selectedSpace],
  );
  const selectedHostDisplay = useMemo(
    () => (selectedHost ? { label: selectedHost.label } : null),
    [selectedHost],
  );
  const togglePolicy = useCallback(
    (key: keyof BotsCapabilityPolicy, enabled: boolean) =>
      setPolicy((current) => ({ ...current, [key]: enabled })),
    [],
  );
  const submit = useCallback(() => {
    if (!canCreate) return;
    create({
      name: name.trim(),
      instructions: instructions.trim(),
      ...(serverId ? { computerBinding: { serverId, workspaceId: null, source: null } } : {}),
      ...(mascot ? { mascot } : {}),
      ...(spaceId ? { spaceId } : {}),
      policy,
      ...(canSchedule ? { runSchedule } : {}),
    });
  }, [
    canCreate,
    canSchedule,
    create,
    instructions,
    mascot,
    name,
    policy,
    runSchedule,
    serverId,
    spaceId,
  ]);
  const nameHint = name.trim() ? undefined : t("Give this bot a name to create it.");
  const header = useMemo(() => ({ title: t("New bot") }), [t]);
  // eslint-disable-next-line react-perf/jsx-no-jsx-as-prop -- fixed two-action sheet footer.
  const footer = (
    <View style={styles.footer}>
      <Button variant="outline" onPress={onClose}>
        {t("Cancel")}
      </Button>
      <Button disabled={!canCreate} onPress={submit} testID="song-create-bot-submit">
        {t("Create")}
      </Button>
    </View>
  );
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={header}
      testID="song-create-bot"
      footer={footer}
    >
      <View style={styles.form}>
        <BotLookPicker dotId="new-bot-preview" choice={mascot} onChange={setMascot} />
        <Field label={t("Name")} hint={nameHint} testID="song-create-bot-name-field">
          <FormTextInput
            accessibilityLabel={t("Bot name")}
            initialValue={name}
            autoFocus={!compact}
            maxLength={160}
            onChangeText={setName}
            testID="song-create-bot-name"
          />
        </Field>
        <View style={[styles.pair, compact && styles.pairCompact]}>
          <View style={styles.pairField}>
            <SelectField
              label={t("Space")}
              value={spaceId}
              selectedDisplay={selectedSpaceDisplay}
              placeholder={t("No Space")}
              emptyText={t("No Spaces")}
              options={spaceOptions}
              onChange={setSpaceId}
            />
          </View>
          {options.length > 0 && (
            <View style={styles.pairField}>
              <SelectField
                label={t("Computer")}
                value={serverId}
                selectedDisplay={selectedHostDisplay}
                placeholder={t("Choose a computer")}
                emptyText={t("No saved computers")}
                options={options}
                onChange={setServerId}
              />
            </View>
          )}
        </View>
        <SettingsDisclosureRow
          title={t("More options")}
          description={t("Instructions, schedule, permissions")}
          testID="song-create-bot-more"
        >
          <View style={styles.more}>
            <Field
              label={t("Role and instructions")}
              hint={t("Optional. You can change this later.")}
              testID="song-create-bot-instructions-field"
            >
              <FormTextInput
                accessibilityLabel={t("What should this bot do?")}
                initialValue={instructions}
                maxLength={16000}
                multiline
                style={styles.instructions}
                onChangeText={setInstructions}
                testID="song-create-bot-instructions"
              />
            </Field>
            {canSchedule ? (
              <RunScheduleField
                value={runSchedule}
                onChange={setRunSchedule}
                onProblemChange={setScheduleProblem}
              />
            ) : (
              <Text style={styles.scheduleNote} testID="bot-run-schedule-unavailable">
                {selectedHost
                  ? t(
                      scheduleNeedsUpdate
                        ? "Update Amble on {{computer}} to set how often this Bot runs on its own."
                        : "Connect to {{computer}} with Full Access to set how often this Bot runs on its own.",
                      { computer: selectedHost.label },
                    )
                  : t("Choose a computer to set how often this Bot runs on its own.")}
              </Text>
            )}
            {SONG_CAPABILITIES.map((key) => (
              <CapabilitySwitch
                key={key}
                capabilityKey={key}
                label={t(capabilityLabels[key])}
                value={policy[key]}
                onToggle={togglePolicy}
              />
            ))}
          </View>
        </SettingsDisclosureRow>
      </View>
    </AdaptiveModalSheet>
  );
}

function CapabilitySwitch({
  capabilityKey,
  label,
  value,
  onToggle,
}: {
  capabilityKey: keyof BotsCapabilityPolicy;
  label: string;
  value: boolean;
  onToggle(key: keyof BotsCapabilityPolicy, enabled: boolean): void;
}) {
  const change = useCallback(
    (enabled: boolean) => onToggle(capabilityKey, enabled),
    [capabilityKey, onToggle],
  );
  return (
    <View style={styles.permission}>
      <Text style={styles.permissionLabel}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={change} />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: { gap: theme.spacing[4] },
  pair: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[3] },
  pairCompact: { flexDirection: "column", alignItems: "stretch" },
  pairField: { flex: 1, minWidth: 0 },
  more: { gap: theme.spacing[4] },
  permission: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  permissionLabel: { color: theme.colors.foreground, flexShrink: 1 },
  scheduleNote: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  instructions: { minHeight: 96, textAlignVertical: "top" },
  footer: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
}));
