import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { randomUUID } from "expo-crypto";
import {
  SAFETY_REPORT_RECIPIENT_ROLE,
  type SafetyReportPolicy,
  type SafetyReportResult,
} from "@getpaseo/protocol/safety-reporting";
import { Button } from "@/components/ui/button";
import { EditingTextInput } from "@/components/ui/text-input";
import { AccountSection } from "@/features/account-billing/account";
import { createReportSender, type ReportDraft, type ReportTransport } from "./controller";
import { createSafetyReportTransport } from "./transport";
import { isSafetyReportingEnabled } from "./config";

const reasons: Record<ReportDraft["reason"], string> = {
  harm: "Harmful or illegal instructions",
  sexual: "Sexual or exploitative content",
  hate: "Harassment or hate",
  fraud: "Fraud or deception",
  privacy: "Privacy concern",
  other: "Other",
};
const messages: Record<string, string> = {
  ACCOUNT_AUTH_REQUIRED:
    "Sign in to Amble below, then review sending details again. Your draft stays here.",
  SAFETY_REPORT_SETUP_REQUIRED:
    "The report receiver is not configured for this build. No report was sent.",
  SAFETY_REPORT_INVALID: "Check the report fields and length. Nothing was sent by this attempt.",
  SAFETY_REPORT_RATE_LIMITED:
    "The receiver has reached its report limit. Your draft stays here; try again later.",
  SAFETY_REPORT_REVIEW_REQUIRED:
    "Your account or the reporting policy changed. Review sending details again.",
  SAFETY_REPORT_UNAVAILABLE:
    "Receipt could not be confirmed. Your draft stays here; you can retry this report.",
};
function safeError(error: unknown) {
  const value = error instanceof Error ? error.message : "";
  const code =
    Object.keys(messages).find((item) => value === item || value.endsWith(`: ${item}`)) ??
    "SAFETY_REPORT_UNAVAILABLE";
  return { code, message: messages[code] };
}
function ReasonOption({
  value,
  selected,
  disabled,
  onChange,
}: {
  value: ReportDraft["reason"];
  selected: boolean;
  disabled: boolean;
  onChange(value: ReportDraft["reason"]): void;
}) {
  const select = useCallback(() => onChange(value), [value, onChange]);
  const optionState = useMemo(() => ({ checked: selected, disabled }), [selected, disabled]);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={optionState}
      disabled={disabled}
      accessibilityLabel={reasons[value]}
      onPress={select}
      style={styles.choice}
    >
      <Text style={styles.text}>
        {selected ? "● " : "○ "}
        {reasons[value]}
      </Text>
    </Pressable>
  );
}
export function SafetyReportForm({
  scope,
  initialExcerpt = "",
  createTransport = createSafetyReportTransport,
  renderContainer,
}: {
  scope: "response" | "application";
  initialExcerpt?: string;
  createTransport?: () => ReportTransport;
  renderContainer?: (content: ReactNode) => ReactNode;
}) {
  const sender = useRef<ReturnType<typeof createReportSender> | null>(null);
  const [excerpt, setExcerpt] = useState(initialExcerpt.slice(0, 8000));
  const [comment, setComment] = useState("");
  const [contact, setContact] = useState("");
  const [reason, setReason] = useState<ReportDraft["reason"]>("other");
  const [consent, setConsent] = useState(false);
  const [policy, setPolicy] = useState<SafetyReportPolicy | null>(null);
  const [receipt, setReceipt] = useState<Extract<SafetyReportResult, { phase: "received" }> | null>(
    null,
  );
  const [error, setError] = useState<ReturnType<typeof safeError> | null>(null);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const inFlight = useRef(false);
  useEffect(() => {
    if (!isSafetyReportingEnabled()) return;
    generation.current++;
    const owned = createReportSender(createTransport(), randomUUID);
    sender.current = owned;
    inFlight.current = false;
    setBusy(false);
    const close = () => {
      generation.current++;
      sender.current = null;
      owned.close();
    };
    return () => close();
  }, [createTransport]);
  const review = useCallback(async () => {
    const owned = sender.current;
    if (inFlight.current || !owned) return;
    const current = generation.current;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setConsent(false);
    try {
      const next = await owned.policy();
      if (current === generation.current) setPolicy(next);
    } catch (cause) {
      if (current === generation.current) {
        setPolicy(null);
        setError(safeError(cause));
      }
    } finally {
      if (current === generation.current) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }, []);
  const send = useCallback(async () => {
    const owned = sender.current;
    if (inFlight.current || !policy || !consent || !owned) return;
    const current = generation.current;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const next = await owned.submit(
        { scope, excerpt, comment, contact, reason, consent: true },
        policy.version,
      );
      if (current === generation.current) {
        setReceipt(next);
        setExcerpt("");
        setComment("");
        setContact("");
      }
    } catch (cause) {
      if (current === generation.current) {
        const next = safeError(cause);
        setError(next);
        if (["ACCOUNT_AUTH_REQUIRED", "SAFETY_REPORT_REVIEW_REQUIRED"].includes(next.code)) {
          setPolicy(null);
          setConsent(false);
        }
      }
    } finally {
      if (current === generation.current) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }, [scope, excerpt, comment, contact, reason, consent, policy]);
  const toggleConsent = useCallback(() => setConsent((value) => !value), []);
  const consentState = useMemo(() => ({ checked: consent, disabled: busy }), [consent, busy]);
  if (!isSafetyReportingEnabled()) return null;
  const content = receipt ? (
    <View style={styles.form}>
      <Text style={styles.text}>Your report was received.</Text>
      <Text style={styles.text}>Receipt: {receipt.receiptId}</Text>
      <Text style={styles.text}>
        This confirms storage, not a completed review or a response time.
      </Text>
    </View>
  ) : (
    <View style={styles.form} testID="safety-report-form">
      <Text style={styles.text}>
        Review the excerpt and remove private information before sending it to the{" "}
        {SAFETY_REPORT_RECIPIENT_ROLE}. Do not include passwords, source files, private host paths,
        full conversations or unlawful media. No files or images are attached.
      </Text>
      <Text style={styles.text}>
        Support contact: support@lyrestudio.net. Email is available without signing in; an in-app
        report is sent only after you review and choose Send report.
      </Text>
      {initialExcerpt.length > 8000 ? (
        <Text style={styles.text}>
          The response was shortened to 8,000 characters. Edit the excerpt to include the relevant
          part.
        </Text>
      ) : null}
      <Text style={styles.label}>Excerpt (optional, up to 8,000 characters)</Text>
      <EditingTextInput
        accessibilityLabel="Report excerpt"
        initialValue={excerpt}
        onChangeText={setExcerpt}
        multiline
        maxLength={8000}
        style={styles.input}
        editable={!busy}
      />
      <Text style={styles.label}>Reason</Text>
      <View accessibilityRole="radiogroup">
        {(Object.keys(reasons) as ReportDraft["reason"][]).map((value) => (
          <ReasonOption
            key={value}
            value={value}
            selected={reason === value}
            disabled={busy}
            onChange={setReason}
          />
        ))}
      </View>
      <Text style={styles.label}>Explanation (optional, up to 2,000 characters)</Text>
      <EditingTextInput
        accessibilityLabel="Report explanation"
        initialValue={comment}
        onChangeText={setComment}
        multiline
        maxLength={2000}
        style={styles.input}
        editable={!busy}
      />
      <Text style={styles.label}>Contact email (optional)</Text>
      <EditingTextInput
        accessibilityLabel="Report contact email"
        initialValue={contact}
        onChangeText={setContact}
        maxLength={254}
        autoCapitalize="none"
        keyboardType="email-address"
        style={styles.input}
        editable={!busy}
      />
      <Text style={styles.text}>
        Include an excerpt or an explanation. This report is sent to Amble&#39;s receiver separately
        from encrypted phone-to-computer project traffic. The reviewer can read what you send.
      </Text>
      {error ? (
        <View accessibilityRole="alert">
          <Text style={styles.text}>{error.message}</Text>
          <Text style={styles.text}>{error.code}</Text>
        </View>
      ) : null}
      {error?.code === "ACCOUNT_AUTH_REQUIRED" ? <AccountSection /> : null}
      {policy ? (
        <>
          <Text style={styles.text}>
            Recipient: {policy.recipient} ({policy.contact}).{" "}
            {policy.version.startsWith("review-delete-v1.")
              ? "Report content is deleted when reviewed. A hash of the random request ID remains until its original expiry to prevent an old retry from recreating the report. "
              : "Review does not delete a report. "}
            Unreviewed reports become unavailable {policy.retentionDays} days after receipt; expiry
            cleanup must run to remove stored rows. Deleting your Amble account removes its report
            data. {policy.backupNotice}
          </Text>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={consentState}
            accessibilityLabel="I agree to send the reviewed report"
            disabled={busy}
            onPress={toggleConsent}
            style={styles.choice}
          >
            <Text style={styles.text}>
              {consent ? "☑ " : "☐ "}I agree to send this reviewed excerpt, reason, explanation and
              optional contact information.
            </Text>
          </Pressable>
          <Button onPress={send} disabled={busy || !consent || !(excerpt.trim() || comment.trim())}>
            Send report
          </Button>
        </>
      ) : (
        <Button onPress={review} disabled={busy}>
          Review sending details
        </Button>
      )}
      {busy ? <Text style={styles.text}>Waiting for the report receiver…</Text> : null}
    </View>
  );
  return renderContainer ? renderContainer(content) : content;
}
const styles = StyleSheet.create((theme) => ({
  form: { gap: theme.spacing[3], padding: theme.spacing[3] },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 20 },
  label: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  input: {
    color: theme.colors.foreground,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    minHeight: 44,
  },
  choice: { minHeight: 44, justifyContent: "center", paddingVertical: 8 },
}));
