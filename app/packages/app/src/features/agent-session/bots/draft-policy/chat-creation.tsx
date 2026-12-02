import { useCallback, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useHostFeature } from "@/runtime/host-features";
import { hostDisplayName } from "@/hosts/host-display-name";
import type { SongCreationIntent } from "@getpaseo/protocol/song-creation";
import { useBotsCreationReview } from "./review";
import { useBotsDraftPolicy } from "./use-draft-policy";
import { runScheduleSummary, useBotRunSchedule } from "../run-schedule";
import { styles } from "../styles";

type HostLabel = Parameters<typeof hostDisplayName>[0];

/**
 * A Bot chat started in the app sends its reviewed Bot request (`song`) with the create request, so the
 * host connects the new chat to the Owner's Bot connections before its first prompt (ADR-0360). It
 * applies wherever a Bot draft is sent from. Only a draft that belongs to no Bot is an ordinary chat:
 * a Bot draft whose request this device does not hold is held back.
 */
export function useBotsChatCreation(input: {
  draftId: string | undefined;
  serverId: string;
  composerState: { selectedProvider: string | null } | null | undefined;
}) {
  const provider = input.composerState?.selectedProvider ?? null;
  const { t } = useTranslation();
  const draft = useBotsDraftPolicy(input.draftId, input.serverId);
  // Not `songCreation`: older hosts advertise that and start an ordinary chat instead.
  const available = useHostFeature(input.serverId, "songChatCreation") === true;
  const schedule = useBotRunSchedule(available ? draft.value?.dotId : undefined, input.serverId);
  const review = useBotsCreationReview(
    draft.value,
    input.serverId,
    available,
    provider,
    schedule.value,
  );
  const blocked =
    !draft.ready || !!draft.error || !!draft.problem || !schedule.ready || review.blocked;
  const { checkpoint, intent } = review;
  const { confirm } = draft;
  /** Locks the reviewed request for this send; refuses rather than sending an ordinary chat. */
  const prepare = useCallback(async (): Promise<SongCreationIntent | undefined> => {
    if (blocked) throw new Error("SONG_CREATION_REVIEW_REQUIRED");
    await confirm();
    await checkpoint();
    return intent ?? undefined;
  }, [blocked, confirm, checkpoint, intent]);
  const { retry, discard } = draft;
  const discardDraft = useCallback(() => {
    void discard();
  }, [discard]);
  // Only what this host will create is ever shown.
  const shown = available ? intent?.runSchedule : undefined;
  return {
    blocked,
    prepare,
    submitDisabled: (disabled: boolean | undefined) => !!disabled || blocked,
    render(hosts: readonly HostLabel[], disabled: boolean): ReactNode {
      const computerName = hostDisplayName(
        hosts.find((host) => host.serverId === input.serverId) ?? { serverId: input.serverId },
      );
      return (
        <>
          {draft.error && (
            <View style={styles.section}>
              <Text accessibilityRole="alert" style={styles.muted}>
                {`${t("Saved Bot access could not be loaded. Your draft stays here.")} (${draft.error})`}
              </Text>
              <Button variant="outline" size="sm" onPress={retry}>
                {t("Retry Bot access")}
              </Button>
              <Button variant="ghost" size="sm" onPress={discardDraft}>
                {t("Continue without Bot tools")}
              </Button>
            </View>
          )}
          {draft.problem && (
            <View style={styles.section}>
              <Text accessibilityRole="alert" style={styles.muted}>
                {draft.problem === "missing"
                  ? `${t("This Bot chat has no Bot settings on this device. Open it on the device that prepared it, or start a new chat from the Bot. Your draft stays here.")} (SONG_CREATION_REQUEST_MISSING)`
                  : `${t("This Bot's settings now need a linked Space. Link one or turn off optional capabilities in specialist settings. Your draft stays here.")} (SONG_CREATION_HOST_LINK_REQUIRED)`}
              </Text>
            </View>
          )}
          {!draft.problem && review.render(computerName, disabled)}
          {schedule.failed && (
            <View style={styles.section}>
              <Text accessibilityRole="alert" style={styles.muted}>
                {`${t("This Bot's saved schedule could not be read from this computer. Your draft stays here.")} (SONG_RUN_SCHEDULE_UNAVAILABLE)`}
              </Text>
              <Button variant="outline" size="sm" onPress={schedule.retry}>
                {t("Retry")}
              </Button>
            </View>
          )}
          {shown && (
            <Text style={styles.muted} testID="bot-run-schedule-note">
              {`${t("Runs on its own")}: ${t(runScheduleSummary(shown))}.`}
              {shown.type === "off"
                ? ""
                : ` ${t("Scheduled runs use your account's usage limits.")}`}
            </Text>
          )}
        </>
      );
    },
  };
}
