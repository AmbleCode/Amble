import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  AccountDeletionResultSchema,
  type AccountDeletionPolicy,
  type AccountDeletionRequest,
  type AccountDeletionResult,
} from "@getpaseo/protocol/account-deletion";
import { getDesktopHost, type AccountBridge } from "@/desktop/host";
import { Button } from "@/components/ui/button";
import { EditingTextInput } from "@/components/ui/text-input";
import { settingsStyles } from "@/styles/settings";
import { getAccountBridge } from "./runtime";
import {
  DELETION_COMPLETION_TEXT,
  deletionPendingText,
  deletionRetentionText,
  deletionStripeText,
  isZeroDayDeletionPolicy,
} from "./deletion-copy";

function emailDeletionSupport() {
  const url = "mailto:support@lyrestudio.net?subject=Amble%20Studio%20account%20deletion%20request";
  // The desktop window opens no popups, so its opener hands the link to the mail program.
  const desktopOpen = getDesktopHost()?.opener?.openUrl;
  void (desktopOpen ? desktopOpen(url) : Linking.openURL(url)).catch(() => {});
}

const failureMessages: Record<string, string> = {
  ACCOUNT_AUTH_REQUIRED: "Sign in above before requesting account deletion.",
  ACCOUNT_DELETION_REVIEW_REQUIRED:
    "The account or deletion policy changed. Choose Keep account, then review deletion again.",
  ACCOUNT_DELETION_SETUP_REQUIRED:
    "Self-service account deletion is unavailable. No deletion has been started. Email support to request account deletion; we will verify that the account is yours.",
  ACCOUNT_DELETION_RECEIPT_INVALID:
    "The saved request could not be verified. It may not have been received, or its status receipt may have expired.",
  ACCOUNT_DELETION_ALREADY_REQUESTED:
    "A deletion request already exists for this account. Check its status on the device where you requested it.",
  ACCOUNT_STORAGE_UNAVAILABLE:
    "Secure storage is unavailable. Your deletion request has not been confirmed.",
  ACCOUNT_DELETION_BUSY: "The deletion service is busy. Check the status before trying again.",
};
function failure(error: unknown) {
  const text = error instanceof Error ? error.message : "";
  const code = Object.keys(failureMessages).find(
    (key) => text === key || text.endsWith(`: ${key}`),
  );
  return {
    code: code ?? "ACCOUNT_DELETION_RETRY_REQUIRED",
    message: code
      ? failureMessages[code]
      : "The deletion request could not be confirmed. Your saved request is still available; check its status or try again.",
  };
}
export function AccountDeletionSection({
  bridge = getAccountBridge(),
  accountIdentity = null,
}: { bridge?: AccountBridge; accountIdentity?: string | null } = {}) {
  const [result, setResult] = useState<AccountDeletionResult>({ phase: "none" });
  // The policy reviewed in this session, if any; a status read alone never sets it.
  const [reviewedPolicy, setReviewedPolicy] = useState<AccountDeletionPolicy | null>(null);
  const [error, setError] = useState<ReturnType<typeof failure> | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const generation = useRef(0);
  const inFlight = useRef(false);
  const run = useCallback(
    async (input: AccountDeletionRequest) => {
      if (inFlight.current) return;
      if (!bridge?.deletion) {
        setError(failure(new Error("ACCOUNT_DELETION_SETUP_REQUIRED")));
        return;
      }
      const current = generation.current;
      inFlight.current = true;
      setBusy(true);
      setError(null);
      try {
        const next = AccountDeletionResultSchema.parse(await bridge.deletion(input));
        if (current === generation.current) {
          setResult(next);
          if (next.phase === "review") setReviewedPolicy(next.policy);
          if (next.phase === "completed") setReviewedPolicy(null);
        }
      } catch (cause) {
        if (current === generation.current) setError(failure(cause));
      } finally {
        if (current === generation.current) {
          inFlight.current = false;
          setBusy(false);
        }
      }
    },
    [bridge],
  );
  useEffect(() => {
    generation.current++;
    inFlight.current = false;
    setResult({ phase: "none" });
    setReviewedPolicy(null);
    setError(null);
    setBusy(false);
    setConfirmText("");
    if (accountIdentity) void run({ action: "status" });
    const invalidate = () => {
      generation.current++;
    };
    return () => invalidate();
  }, [run, accountIdentity]);
  const review = useCallback(() => {
    void run({ action: "prepare" });
  }, [run]);
  const check = useCallback(() => {
    void run({ action: "status" });
  }, [run]);
  const confirm = useCallback(() => {
    if (result.phase === "review")
      void run({ action: "request", confirm: true, policyVersion: result.policy.version });
  }, [result, run]);
  const cancel = useCallback(() => {
    setResult({ phase: "none" });
    setReviewedPolicy(null);
    setError(null);
    setConfirmText("");
  }, []);
  if (!accountIdentity) return null;
  // No section heading: the card copy already names the action, and the muted
  // header read as a stray label above it.
  return (
    <View style={settingsStyles.section}>
      <View style={[settingsStyles.card, styles.card]} testID="account-deletion">
        <Text style={styles.text}>
          Delete your Amble account, its computer registrations, cloud access and account data.
          Local projects, provider histories and manually paired devices remain on their devices.
        </Text>
        {error ? (
          <View accessibilityRole="alert">
            <Text style={styles.text}>{error.message}</Text>
            <Text style={styles.code}>{error.code}</Text>
            {error.code === "ACCOUNT_DELETION_SETUP_REQUIRED" ? (
              <Text
                style={styles.text}
                accessibilityRole="link"
                selectable
                onPress={emailDeletionSupport}
              >
                Email support@lyrestudio.net to request deletion
              </Text>
            ) : null}
          </View>
        ) : null}
        {result.phase === "review" ? (
          <>
            <Text style={styles.text}>
              This removes {result.hostCount} cloud computer registration
              {result.hostCount === 1 ? "" : "s"}. This action cannot be undone.
            </Text>
            <Text style={styles.text}>{deletionStripeText(result.policy)}</Text>
            <Text style={styles.text}>
              Apple and Google subscriptions must be managed separately in your store account.
              Deleting Amble does not cancel those subscriptions. Store cancellation is not a
              prerequisite to requesting Amble deletion. Account removal remains pending until
              processing completes.
            </Text>
            {result.billingWaitUntil ? (
              <Text style={styles.text}>
                A Stripe checkout may still be pending. Account removal waits until that checkout
                expires and billing is checked. You can request deletion now.
              </Text>
            ) : null}
            {isZeroDayDeletionPolicy(result.policy) ? (
              <Text style={styles.text}>{DELETION_COMPLETION_TEXT}</Text>
            ) : null}
            <Text style={styles.text} testID="account-deletion-retention">
              {deletionRetentionText(result.policy)}
            </Text>
            <Text style={styles.text}>{result.policy.backupNotice}</Text>
            <Text style={styles.text}>Type DELETE to confirm</Text>
            <EditingTextInput
              accessibilityLabel="Type DELETE to confirm account deletion"
              testID="account-deletion-confirm-input"
              onChangeText={setConfirmText}
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!busy}
              style={styles.input}
              placeholder="DELETE"
            />
            <Button
              variant="destructive"
              disabled={busy || confirmText !== "DELETE"}
              onPress={confirm}
            >
              Confirm account deletion
            </Button>
            <Button variant="outline" disabled={busy} onPress={cancel}>
              Keep account
            </Button>
          </>
        ) : null}
        {result.phase === "requested" || result.phase === "processing" ? (
          <>
            <PendingStatus phase={result.phase} reviewedPolicy={reviewedPolicy} />
            {result.code === "ACCOUNT_DELETION_BILLING_PENDING" ? (
              <Text style={styles.text}>
                Processing is waiting for a pending Stripe checkout to expire.
              </Text>
            ) : null}
            {result.code === "ACCOUNT_DELETION_RETRY_REQUIRED" ? (
              <Text style={styles.text}>
                Processing needs another attempt. Your request remains saved.
              </Text>
            ) : null}
            <Button disabled={busy} onPress={check}>
              Check deletion status
            </Button>
          </>
        ) : null}
        {result.phase === "completed" ? (
          <Text style={styles.text}>
            Your Amble account was deleted. Your local projects and manually paired devices remain
            on their devices.
          </Text>
        ) : null}
        {result.phase === "none" ? (
          <Button variant="outline" disabled={busy} onPress={review}>
            Delete Amble account
          </Button>
        ) : null}
        {error ? (
          <Button variant="outline" disabled={busy} onPress={check}>
            Check saved request
          </Button>
        ) : null}
        {busy ? <Text style={styles.text}>Checking account deletion…</Text> : null}
      </View>
    </View>
  );
}
/** Pending copy; the backup/processor explanation needs an exact zero-day review. */
function PendingStatus({
  phase,
  reviewedPolicy,
}: {
  phase: "requested" | "processing";
  reviewedPolicy: AccountDeletionPolicy | null;
}) {
  const explanation = deletionPendingText(reviewedPolicy);
  return (
    <Text style={styles.text}>
      Your deletion request was received. Account removal is{" "}
      {phase === "processing" ? "being processed" : "pending"}.
      {explanation ? ` ${explanation}` : null}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: { gap: theme.spacing[3], padding: theme.spacing[4] },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 20 },
  code: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.code },
  input: {
    padding: theme.spacing[3],
    color: theme.colors.foreground,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
}));
