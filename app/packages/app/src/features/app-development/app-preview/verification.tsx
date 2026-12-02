import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { Button } from "@/components/ui/button";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { ScrollView } from "@/components/ui/scroll-view";
import { StyleSheet } from "react-native-unistyles";

type Code = NonNullable<WorkspaceScriptPayload["verification"]>["code"];
const verificationHeader = { title: "Live preview checks" };
const details: Record<Code, string> = {
  PREVIEW_HTTP_OK: "The preview server responded successfully.",
  PREVIEW_HTTP_ERROR:
    "The preview returned an unsuccessful response. Check its routing or service logs. Redirects are not followed.",
  PREVIEW_NOT_RUNNING:
    "No running registered preview was found. Start its configured service and retry.",
  PREVIEW_CHECK_TIMEOUT:
    "The preview did not respond within four seconds. Check its service logs and retry.",
  PREVIEW_CHECK_FAILED: "The preview connection failed. Check its service logs and retry.",
  PREVIEW_CHECK_CANCELLED: "The check was cancelled. Run verification again.",
  PREVIEW_CHECK_BUSY: "Other preview checks are running. Try again shortly.",
  PREVIEW_SERVICE_CHANGED:
    "The service stopped or changed during verification. Run verification again.",
};

export interface PreviewVerificationSheetProps {
  client: Pick<DaemonClient, "verifyWorkspaceScripts"> | null;
  workspaceId: string;
  visible: boolean;
  onClose: () => void;
}

/**
 * Read-only checks preserve agent sessions, browser state and unsaved source.
 * The Browser tools menu opens this sheet; the check runs when it becomes visible.
 */
export function PreviewVerificationSheet({
  client,
  workspaceId,
  visible,
  onClose,
}: PreviewVerificationSheetProps) {
  const generation = useRef(0);
  const [pending, setPending] = useState(false);
  const [scripts, setScripts] = useState<WorkspaceScriptPayload[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const verify = useCallback(async () => {
    if (!client) return;
    const current = ++generation.current;
    setPending(true);
    setError(null);
    setScripts(null);
    try {
      const result = await client.verifyWorkspaceScripts(workspaceId);
      if (current !== generation.current) return;
      if (result.error) {
        setError(
          "PREVIEW_CHECK_FAILED · Unable to check this workspace. Reconnect to its host and retry.",
        );
      } else setScripts(result.scripts ?? []);
    } catch {
      if (current === generation.current) {
        setError(
          "PREVIEW_CHECK_FAILED · Unable to check this workspace. Reconnect to its host and retry.",
        );
      }
    } finally {
      if (current === generation.current) setPending(false);
    }
  }, [client, workspaceId]);
  useEffect(() => {
    if (!visible) {
      generation.current++;
      setPending(false);
      setScripts(null);
      setError(null);
      return;
    }
    void verify();
  }, [visible, verify]);
  const retry = useCallback(() => {
    void verify();
  }, [verify]);
  const services = scripts?.filter((script) => script.type === "service");
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={verificationHeader}
      desktopMaxWidth={520}
      testID="studio-verification-dialog"
    >
      <ScrollView style={styles.results} testID="studio-verification-results">
        {pending ? <Text style={styles.text}>Checking preview...</Text> : null}
        {error ? <Text style={styles.text}>{error}</Text> : null}
        {services?.length === 0 ? (
          <Text style={styles.text}>
            No preview service is configured. Open project settings to add one.
          </Text>
        ) : null}
        {services?.map((script) => (
          <View key={script.scriptName}>
            <Text style={styles.text}>
              {script.scriptName} · {script.lifecycle}
              {script.exitCode != null ? ` · Exit ${script.exitCode}` : ""}
            </Text>
            <Text style={styles.text} testID={`studio-verification-${script.scriptName}`}>
              {script.verification
                ? `${script.verification.code}${
                    script.verification.httpStatus
                      ? ` · HTTP ${script.verification.httpStatus}`
                      : ""
                  } · ${details[script.verification.code]}`
                : "Endpoint verification is unavailable on this host. Update the host and retry."}
            </Text>
          </View>
        ))}
        <Text style={styles.text}>
          These checks do not run project tests or inspect browser-side errors.
        </Text>
        <Button
          variant="outline"
          size="sm"
          disabled={pending || !client}
          onPress={retry}
          testID="studio-verify-retry"
        >
          Retry checks
        </Button>
        <Button variant="ghost" size="sm" onPress={onClose}>
          Close checks
        </Button>
      </ScrollView>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  results: { maxHeight: 360, padding: theme.spacing[4] },
  text: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    marginBottom: theme.spacing[2],
  },
}));
