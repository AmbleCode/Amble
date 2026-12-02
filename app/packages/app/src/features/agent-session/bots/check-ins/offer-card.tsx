import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { botsCheckInsResources } from "@/i18n/resources/bots-check-ins";
import { runFrequencyLabel, type RunFrequencyPreset } from "../bot-dock/run-frequency";
import type { Dot, DotChat } from "../model";
import {
  CADENCE_CHOICES,
  checkInSubjectKey,
  FOCUS_MAX,
  type CheckInFailure,
  type CheckInOffer,
} from "./model";
import { getDeviceCheckInDismissals, offerDismissalKey, useCheckInDismissals } from "./dismissals";
import { useCheckIns } from "./use-check-ins";

const FAILURE_KEY: Record<CheckInFailure, string> = {
  busy: "errBusy",
  paused: "errPaused",
  floor: "errFloor",
  cap: "errCap",
  denied: "denied",
  duplicate: "errDuplicate",
  failed: "errFailed",
};
type T = ReturnType<typeof useTranslation>["t"];
const DEFAULTS: Record<string, string> = botsCheckInsResources.en;
const tx = (t: T, key: string, values?: Record<string, unknown>) =>
  t(`botsCheckIns.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values });

/** What the check-in is asked to look for: the Bot's words, plus the place when it named one. */
export function offerFocus(offer: CheckInOffer): string {
  const place = offer.link ? `Place: ${offer.link}` : "";
  return [offer.focus, place].filter(Boolean).join(" ").slice(0, FOCUS_MAX);
}

/**
 * A Bot's offer to keep an eye on one thing, drawn under its `offer_check_in` call. Nothing is
 * scheduled until the Owner picks how often and turns it on; that makes the same ordinary check-in
 * schedule as the New check-in form, through the Owner's own schedule permission. A subject that
 * already has a check-in shows it instead and offers nothing; a declined offer stays declined on
 * this device. Where the host refuses the Owner's schedule read (a Viewer, an older host), nothing
 * is drawn.
 */
export function CheckInOfferCard({
  serverId,
  agentId,
  chat,
  dot,
  offer,
  active,
}: {
  serverId: string;
  agentId: string;
  chat: DotChat;
  dot: Dot;
  offer: CheckInOffer;
  active: boolean;
}) {
  const { t } = useTranslation();
  const model = useCheckIns({ serverId, agentId, active, chat, dot, withResults: false });
  const dismissed = useCheckInDismissals();
  const [cadence, setCadence] = useState<RunFrequencyPreset | null>(null);
  const key = checkInSubjectKey(offer.subject);
  const dismissal = offerDismissalKey(agentId, key);
  const existing = useMemo(
    () => model.all.find((entry) => checkInSubjectKey(entry.subject) === key) ?? null,
    [model.all, key],
  );
  const options = useMemo<SelectFieldOption<RunFrequencyPreset>[]>(
    () =>
      CADENCE_CHOICES.map((value) => ({
        id: value,
        value,
        label: runFrequencyLabel(value, (k) => t(k)),
      })),
    [t],
  );
  const display = useMemo(
    () => (cadence ? { label: runFrequencyLabel(cadence, (k) => t(k)) } : null),
    [cadence, t],
  );
  const decline = useCallback(() => void getDeviceCheckInDismissals().add(dismissal), [dismissal]);
  const accept = useCallback(() => {
    if (!cadence) return;
    void model.create({
      subject: offer.subject,
      focus: offerFocus(offer),
      trigger: "schedule",
      cadence,
    });
  }, [cadence, model, offer]);
  // Nothing before the host has answered, and nothing where it refuses the Owner's schedule read.
  if (model.phase !== "ready") return null;
  if (existing)
    return (
      <View style={styles.note} testID="bot-check-in-offer-on">
        <Text style={styles.hint}>{tx(t, "offerOn", { subject: offer.subject })}</Text>
      </View>
    );
  if (dismissed.has(dismissal))
    return (
      <View style={styles.note} testID="bot-check-in-offer-declined">
        <Text style={styles.hint}>{tx(t, "offerDeclined", { subject: offer.subject })}</Text>
      </View>
    );
  const busy = model.pending !== null;
  return (
    <View style={styles.card} testID="bot-check-in-offer">
      <Text style={styles.title}>{tx(t, "offerTitle", { subject: offer.subject })}</Text>
      <Text style={styles.hint}>{tx(t, "offerBody")}</Text>
      {offer.focus ? (
        <Text selectable style={styles.text}>
          {tx(t, "offerFocus", { focus: offer.focus })}
        </Text>
      ) : null}
      {offer.link ? (
        <Text selectable style={styles.hint}>
          {offer.link}
        </Text>
      ) : null}
      <SelectField
        label={tx(t, "cadence")}
        size="sm"
        value={cadence}
        selectedDisplay={display}
        options={options}
        onChange={setCadence}
        placeholder={tx(t, "cadencePlaceholder")}
        emptyText={tx(t, "cadencePlaceholder")}
        hint={tx(t, "cadenceFloor")}
        disabled={busy}
        testID="bot-check-in-offer-cadence"
        triggerTestID="bot-check-in-offer-cadence-button"
      />
      {model.failure && (
        <Text accessibilityRole="alert" style={styles.error}>
          {tx(t, FAILURE_KEY[model.failure.kind], {
            code: model.failure.code,
            name: model.failure.name,
          })}
        </Text>
      )}
      <View style={styles.row}>
        <Button
          size="sm"
          disabled={busy || !cadence}
          onPress={accept}
          testID="bot-check-in-offer-accept"
        >
          {busy ? tx(t, "working") : tx(t, "offerAccept")}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onPress={decline}
          testID="bot-check-in-offer-decline"
        >
          {tx(t, "offerDecline")}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    marginVertical: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  note: { marginVertical: theme.spacing[2] },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
}));
