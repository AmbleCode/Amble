// Review cards: options a Bot shows for the person to mark Approve, Change or Skip,
// with notes, sent once as their next message. Adapted from Hermes Conduit (MIT),
// ios Conduit/Cards/RichReviewCard.swift and RichReviewCardViews.swift (Copyright (c)
// 2026 Hermes Conduit), and changed for Amble's React Native cards and answer flow.
import { useCallback, useMemo, useRef, useState } from "react";
import { Image, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ReviewArgs } from "@getpaseo/protocol/bot-generative-results";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { CardFrame, styles } from "./frame";
import { reviewAnswer, type ReviewChoice, type ReviewDecision } from "./model";
import type { AnswerPort } from "./questions";

type SendState = "idle" | "sending" | "sent" | "failed";

const DECISIONS: readonly ReviewDecision[] = ["approve", "change", "skip"];

function decisionWord(t: (key: string) => string, decision: ReviewDecision): string {
  return decision === "approve" ? t("Approve") : decision === "change" ? t("Change") : t("Skip");
}

export function ReviewCard({ value, port }: { value: ReviewArgs; port: AnswerPort }) {
  const { t } = useTranslation();
  const [decisions, setDecisions] = useState<Record<string, ReviewDecision>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [state, setState] = useState<SendState>("idle");
  const [sentText, setSentText] = useState<string | null>(null);
  const busy = useRef(false);
  const answered = port.answer ?? sentText;
  const open = port.interactive && !port.replied && state !== "sent";
  const finished = state === "sent" || port.replied;
  const chosen = useMemo(() => {
    if (!answered) return null;
    // Show what the sent answer said, if it reads back; otherwise keep the local pick.
    const header = `My review of "${value.title}":\n`;
    if (!answered.startsWith(header)) return null;
    const parsed = new Map<string, ReviewChoice>();
    for (const line of answered.slice(header.length).trimEnd().split("\n")) {
      if (!line.startsWith("- ")) continue;
      const colon = line.indexOf(": ");
      if (colon < 2) continue;
      const label = line.slice(2, colon);
      const rest = line.slice(colon + 2);
      const separator = rest.indexOf(" — ");
      const word = separator >= 0 ? rest.slice(0, separator) : rest;
      const decision =
        word === "Approve"
          ? "approve"
          : word === "Change"
            ? "change"
            : word === "Skip"
              ? "skip"
              : null;
      if (decision)
        parsed.set(label, {
          decision,
          ...(separator >= 0 ? { note: rest.slice(separator + 3) } : {}),
        });
    }
    return parsed;
  }, [answered, value.title]);
  const pick = useCallback(
    (label: string, decision: ReviewDecision) => {
      if (!open || state === "sending") return;
      setDecisions((current) => ({ ...current, [label]: decision }));
    },
    [open, state],
  );
  const note = useCallback((label: string, text: string) => {
    setNotes((current) => ({ ...current, [label]: text }));
  }, []);
  const complete = value.options.every((option) => decisions[option.label]);
  const send = useCallback(async () => {
    if (busy.current || !open || !complete) return;
    busy.current = true;
    setState("sending");
    const choices: Record<string, ReviewChoice> = {};
    for (const option of value.options) {
      const decision = decisions[option.label] ?? "skip";
      const text = notes[option.label]?.trim();
      choices[option.label] = text ? { decision, note: text } : { decision };
    }
    const message = reviewAnswer(value, choices);
    try {
      await port.send(message);
      setSentText(message);
      setState("sent");
    } catch {
      busy.current = false;
      setState("failed");
    }
  }, [complete, decisions, notes, open, port, value]);
  let noteText: string | null = null;
  if (state === "failed" && !port.replied) noteText = t("Could not send the review. Try again.");
  else if (state === "sent") noteText = t("Sent");
  else if (port.replied) noteText = t("You replied after this.");
  else if (!port.interactive) noteText = t("Answer in the Bot's conversation.");
  return (
    <CardFrame title={value.title} testID="bot-generative-review">
      {value.summary ? (
        <Text selectable style={styles.text}>
          {value.summary}
        </Text>
      ) : null}
      <View style={styles.list}>
        {value.options.map((option) => {
          const decision = chosen?.get(option.label)?.decision ?? decisions[option.label];
          return (
            <View
              key={option.label}
              style={local.option}
              testID={`bot-review-option-${option.label}`}
            >
              {option.image ? (
                <Image
                  source={{ uri: option.image }}
                  style={local.image}
                  resizeMode="contain"
                  accessibilityLabel={option.label}
                />
              ) : null}
              <Text selectable style={styles.text}>
                {option.label}
              </Text>
              {option.description ? (
                <Text selectable style={styles.hint}>
                  {option.description}
                </Text>
              ) : null}
              <View style={styles.row}>
                {DECISIONS.map((choice) => (
                  <Button
                    key={choice}
                    size="sm"
                    variant={decision === choice ? "default" : "outline"}
                    disabled={!open || state === "sending" || finished}
                    onPress={() => pick(option.label, choice)}
                    testID={`bot-review-${choice}-${option.label}`}
                  >
                    {decisionWord(t, choice)}
                  </Button>
                ))}
              </View>
              {decision ? (
                <FormTextInput
                  size="sm"
                  initialValue={notes[option.label] ?? chosen?.get(option.label)?.note ?? ""}
                  onChangeText={(text) => note(option.label, text)}
                  editable={open && state !== "sending"}
                  maxLength={400}
                  placeholder={t("Note (optional)")}
                  accessibilityLabel={t("Note for {{option}}", { option: option.label })}
                  testID={`bot-review-note-${option.label}`}
                />
              ) : null}
            </View>
          );
        })}
      </View>
      {open ? (
        <View style={styles.row}>
          <Button
            size="sm"
            disabled={!complete || state === "sending"}
            onPress={() => void send()}
            testID="bot-review-send"
          >
            {t("Send review")}
          </Button>
        </View>
      ) : null}
      {noteText ? (
        <Text style={local.hint} testID="bot-review-note">
          {noteText}
        </Text>
      ) : null}
    </CardFrame>
  );
}

const local = StyleSheet.create((theme) => ({
  option: {
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  image: { width: "100%", height: 120, borderRadius: theme.borderRadius.sm },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
