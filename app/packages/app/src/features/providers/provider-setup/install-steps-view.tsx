import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import Check from "lucide-react-native/icons/check";
import Circle from "lucide-react-native/icons/circle";
import X from "lucide-react-native/icons/x";
import * as Clipboard from "expo-clipboard";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import type { Theme } from "@/styles/theme";
import { MINIMUM_NODE_VERSION, type InstallStep, type InstallStepState } from "./install-steps";
import type { ProviderInstallSnapshot } from "@/desktop/host";

type JobRuntime = NonNullable<NonNullable<ProviderInstallSnapshot["job"]>["runtime"]>;

/** Commands for installing Node.js yourself; the same ones are shown and copied. */
const NODE_INSTALL_COMMANDS = ["winget install OpenJS.NodeJS.LTS", "brew install node"] as const;

const Spinner = withUnistyles(LoadingSpinner);
const spinnerColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const ThemedCheck = withUnistyles(Check, (theme: Theme) => ({ color: theme.colors.statusSuccess }));
const ThemedX = withUnistyles(X, (theme: Theme) => ({ color: theme.colors.statusDanger }));
const ThemedCircle = withUnistyles(Circle, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => live && setReduced(value));
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}

function StepIndicator({ state, reduced }: { state: InstallStepState; reduced: boolean }) {
  // Shape, not colour, carries the state: check, cross, spinner/ellipsis, hollow dot,
  // question mark while the host waits for an answer.
  if (state === "done") return <ThemedCheck size={18} />;
  if (state === "failed" || state === "cancelled" || state === "declined")
    return <ThemedX size={18} />;
  if (state === "waiting") return <Text style={styles.ellipsis}>?</Text>;
  if (state === "active")
    return reduced ? <Text style={styles.ellipsis}>…</Text> : <Spinner uniProps={spinnerColor} />;
  return <ThemedCircle size={14} />;
}

export interface InstallStepsViewProps {
  steps: InstallStep[];
  providerName: string;
  /** Present while the install is running; offers cancel. */
  onCancel?: () => void;
  /** Present after a failure or cancel; offers retry. */
  onRetry?: () => void;
  /** Plain-text failure reason, also what Copy details copies. */
  failure?: string;
  busy?: boolean;
  /** What the host found when it looked for npm; explains the npm row. */
  runtime?: JobRuntime | null;
  /** Present while the host waits for the person to allow installing Node.js and npm. */
  consent?: { onAllow: () => void; onDeny: () => void };
  /** The person said "Not now" (or did not answer): nothing was installed. */
  outcome?: "declined" | "expired";
}

function ConsentPanel({
  providerName,
  runtime,
  onAllow,
  onDeny,
}: {
  providerName: string;
  runtime?: JobRuntime | null;
  onAllow: () => void;
  onDeny: () => void;
}) {
  const { t } = useTranslation();
  const heading = useRef<View>(null);
  useEffect(() => {
    // Move the reader to the question, not onto Allow, so a stray Enter cannot approve it.
    if (Platform.OS === "web") (heading.current as unknown as HTMLElement | null)?.focus?.();
  }, []);
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDeny();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onDeny]);
  let reason = t("installSteps.consent.missing");
  if (runtime?.source === "too-old")
    reason = t("installSteps.consent.tooOld", {
      version: runtime.nodeVersion ?? "?",
      minimum: MINIMUM_NODE_VERSION,
      provider: providerName,
    });
  else if (runtime?.source === "unusable") reason = t("installSteps.consent.unusable");
  return (
    <View
      role="group"
      accessibilityRole="none"
      aria-labelledby="provider-install-consent-title"
      style={styles.consent}
      testID="provider-install-consent"
    >
      <View
        ref={heading}
        tabIndex={-1}
        focusable
        accessible
        accessibilityRole="header"
        role="heading"
        nativeID="provider-install-consent-title"
      >
        <Text style={styles.consentTitle}>
          {t("installSteps.consent.title", { provider: providerName })}
        </Text>
      </View>
      <Text style={styles.text}>{reason}</Text>
      <Text style={styles.text}>{t("installSteps.consent.what")}</Text>
      <Text style={styles.next}>{t("installSteps.consent.expires")}</Text>
      <View style={styles.actions}>
        <Button onPress={onAllow} style={styles.action} testID="provider-install-allow">
          {t("installSteps.consent.allow")}
        </Button>
        <Button
          variant="secondary"
          onPress={onDeny}
          style={styles.action}
          testID="provider-install-deny"
        >
          {t("installSteps.consent.deny")}
        </Button>
      </View>
    </View>
  );
}

function DeclinedOutcome({
  outcome,
  providerName,
}: {
  outcome: "declined" | "expired";
  providerName: string;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = useCallback(async () => {
    if (await Clipboard.setStringAsync(NODE_INSTALL_COMMANDS.join("\n")).catch(() => false))
      setCopied(true);
  }, []);
  return (
    <View style={styles.consent} testID="provider-install-declined" accessibilityRole="alert">
      <Text style={styles.consentTitle}>{t("installSteps.declined.title")}</Text>
      <Text style={styles.text}>
        {outcome === "expired"
          ? t("installSteps.declined.expiredBody")
          : t("installSteps.declined.body", {
              provider: providerName,
              minimum: MINIMUM_NODE_VERSION,
            })}
      </Text>
      <Text style={styles.text}>{t("installSteps.declined.commands")}</Text>
      <Text selectable style={styles.code}>
        {NODE_INSTALL_COMMANDS.join("\n")}
      </Text>
      <Text style={styles.next}>{t("installSteps.declined.linux")}</Text>
      <Button variant="secondary" onPress={copy} style={styles.action}>
        {copied ? t("installSteps.copied") : t("installSteps.declined.copyCommands")}
      </Button>
    </View>
  );
}

export function InstallStepsView({
  steps,
  providerName,
  onCancel,
  onRetry,
  failure,
  busy,
  runtime,
  consent,
  outcome,
}: InstallStepsViewProps) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [copied, setCopied] = useState(false);
  const active = steps.find((step) => step.state !== "done" && step.state !== "pending");
  const label = useCallback(
    (id: InstallStep["id"]) => t(`installSteps.step.${id}`, { provider: providerName }),
    [t, providerName],
  );
  const stateText = useCallback((state: InstallStepState) => t(`installSteps.state.${state}`), [t]);
  // The npm row is the one place the host's finding is stated (version and where).
  const npmResult = useCallback(
    (state: InstallStepState): string | null => {
      if (!runtime || state === "pending" || state === "active") return null;
      if (runtime.source === "system")
        return t("installSteps.found", {
          npm: runtime.npmVersion ?? "?",
          node: runtime.nodeVersion ?? "?",
          path: runtime.path ?? "",
        });
      if (runtime.source === "missing") return t("installSteps.npmResult.missing");
      if (runtime.source === "too-old")
        return t("installSteps.npmResult.tooOld", { version: runtime.nodeVersion ?? "?" });
      if (runtime.source === "unusable") return t("installSteps.npmResult.unusable");
      return null;
    },
    [runtime, t],
  );
  const copy = useCallback(async () => {
    const step = active ? label(active.id) : "";
    const text = [step, failure].filter(Boolean).join(": ");
    if (await Clipboard.setStringAsync(text).catch(() => false)) setCopied(true);
  }, [active, failure, label]);
  return (
    <View style={styles.root} testID="provider-install-steps">
      <Text style={styles.title}>{t("installSteps.title", { provider: providerName })}</Text>
      <View
        role="list"
        accessibilityRole="list"
        accessibilityLiveRegion="polite"
        aria-live="polite"
        style={styles.list}
      >
        {steps.map((step) => (
          <View
            key={step.id}
            role="listitem"
            accessible
            accessibilityLabel={`${label(step.id)}: ${stateText(step.state)}`}
            style={styles.row}
            testID={`provider-install-step-${step.id}`}
            dataSet={{ state: step.state }}
          >
            <View style={styles.indicator}>
              <StepIndicator state={step.state} reduced={reduced} />
            </View>
            <View style={styles.rowText}>
              <Text style={[styles.label, step.state === "pending" && styles.labelPending]}>
                {label(step.id)}
              </Text>
              <Text style={styles.state}>{stateText(step.state)}</Text>
              {step.state === "active" || step.state === "waiting" ? (
                <Text style={styles.detail}>{t(`installSteps.detail.${step.id}`)}</Text>
              ) : null}
              {step.id === "npm" && npmResult(step.state) ? (
                <Text selectable style={styles.detail}>
                  {npmResult(step.state)}
                </Text>
              ) : null}
            </View>
          </View>
        ))}
      </View>
      {consent ? (
        <ConsentPanel
          providerName={providerName}
          runtime={runtime}
          onAllow={consent.onAllow}
          onDeny={consent.onDeny}
        />
      ) : null}
      {outcome ? <DeclinedOutcome outcome={outcome} providerName={providerName} /> : null}
      {failure && !outcome ? (
        <Text selectable style={styles.failure} accessibilityRole="alert">
          {failure}
        </Text>
      ) : null}
      {consent ? null : onRetry ? (
        <Text style={styles.next}>{t("installSteps.keptProgress")}</Text>
      ) : (
        <Text style={styles.next}>{t("installSteps.continues")}</Text>
      )}
      <View style={styles.actions}>
        {onRetry ? (
          <Button disabled={busy} onPress={onRetry} style={styles.action}>
            {t("installSteps.retry")}
          </Button>
        ) : null}
        {failure && !outcome ? (
          <Button variant="secondary" onPress={copy} style={styles.action}>
            {copied ? t("installSteps.copied") : t("installSteps.copy")}
          </Button>
        ) : null}
        {onCancel ? (
          <Button variant="secondary" onPress={onCancel} style={styles.action}>
            {t("installSteps.cancel")}
          </Button>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3], alignSelf: "stretch" },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
    textAlign: "center",
  },
  list: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
    minHeight: 44,
    padding: theme.spacing[3],
  },
  indicator: { width: 20, height: 20, alignItems: "center", justifyContent: "center" },
  rowText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    ...(Platform.OS === "web" ? { overflowWrap: "anywhere" as const } : {}),
  },
  labelPending: { color: theme.colors.foregroundMuted },
  state: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  detail: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  consent: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
  },
  consentTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
    ...(Platform.OS === "web" ? { overflowWrap: "anywhere" as const } : {}),
  },
  code: {
    color: theme.colors.foreground,
    fontFamily: Platform.OS === "web" ? "monospace" : undefined,
    fontSize: theme.fontSize.sm,
    ...(Platform.OS === "web" ? { overflowWrap: "anywhere" as const } : {}),
  },
  ellipsis: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  failure: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
    ...(Platform.OS === "web" ? { overflowWrap: "anywhere" as const } : {}),
  },
  next: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: theme.spacing[2],
  },
  action: { flexGrow: 1, minWidth: 0 },
}));
