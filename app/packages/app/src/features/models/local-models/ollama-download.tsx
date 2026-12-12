/* eslint-disable react-perf/jsx-no-new-function-as-prop, no-nested-ternary, complexity -- The existing managed-download states render distinct review, progress, recovery and completion actions. */
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { ManagedLocalModelResult } from "@getpaseo/protocol/local-model-managed";
import { Button } from "@/components/ui/button";
import { useHostFeature } from "@/runtime/host-features";
import { openExternalUrl } from "@/utils/open-external-url";
import type { LocalModelsClient } from "./model";
import { RunnerDownloadButton, SetupCard } from "./setup-card";
import { useIsCompactFormFactor } from "@/constants/layout";

interface Props {
  serverId?: string | null;
  client: LocalModelsClient;
  onScan: () => void;
  showSetup?: boolean;
  /** Reports whether Ollama is answering, so a host sheet can make this the primary path. */
  onRunningChange?: (running: boolean) => void;
  /** Drops the card chrome when the surrounding path already frames this. */
  flat?: boolean;
}

/** Ollama is installed by the user. The host only asks that local service to pull
 * a reviewed model and verifies the complete registry digest afterward. */
export function OllamaDownload({
  serverId,
  client,
  onScan,
  showSetup = false,
  onRunningChange,
  flat = false,
}: Props) {
  const compact = useIsCompactFormFactor();
  const supported = useHostFeature(serverId, "localModelManaged");
  const [snapshot, setSnapshot] = useState<ManagedLocalModelResult | null>(null);
  const [review, setReview] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const request = client.managedLocalModel;
  const refresh = useCallback(async () => {
    if (!request) return;
    try {
      setSnapshot(await request.call(client, { operation: "status" }));
    } catch {
      setError("Could not check Ollama on this computer. Reconnect and try again.");
    }
  }, [client, request]);

  useEffect(() => {
    if (!supported || !request) return;
    void refresh();
  }, [supported, request, refresh]);
  const active = snapshot?.job?.phase === "checking" || snapshot?.job?.phase === "downloading";
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      void refresh();
    }, 900);
    return () => clearInterval(timer);
  }, [active, refresh]);

  const running = snapshot?.ollama === "running" && !!snapshot.models[0];
  useEffect(() => {
    onRunningChange?.(running);
  }, [running, onRunningChange]);

  if (!supported || !request) return showSetup ? <SetupCard runner="ollama" flat={flat} /> : null;
  const model = snapshot?.models[0];
  const completed = snapshot?.installed === true || snapshot?.job?.phase === "verified";
  const modelBytes = model ? (model.downloadBytes / 1024 ** 3).toFixed(2) : null;
  const act = async (operation: "pull" | "cancel-pull") => {
    if (!request || !model || pending) return;
    setPending(true);
    setError("");
    try {
      const result = await request.call(
        client,
        operation === "pull"
          ? {
              operation,
              modelId: model.id,
              confirmedLicense: model.license,
              confirmedModelBytes: model.downloadBytes,
            }
          : { operation },
      );
      setSnapshot(result);
      if (result.diagnostic) setError(result.diagnostic.message);
    } catch {
      setError("Could not reach the host. Reconnect and try again.");
    } finally {
      setPending(false);
    }
  };
  return (
    <SetupCard
      runner="ollama"
      flat={flat}
      status={snapshot?.ollama === "unavailable" ? "Not running" : undefined}
    >
      <View style={styles.section} testID="ollama-download">
        {snapshot?.ollama === "unavailable" ? (
          <>
            <Text style={styles.body}>
              Install and start Ollama, then add a model and check again.
            </Text>
            <RunnerDownloadButton runner="ollama" />
            <Button size={compact ? "md" : "sm"} variant="ghost" onPress={() => void refresh()}>
              Check again
            </Button>
            <Text style={styles.muted}>
              Official download. Amble does not install or start Ollama.
            </Text>
          </>
        ) : snapshot?.ollama === "running" && model ? (
          <>
            <Text style={styles.body}>
              Ollama is responding. You can also add a model already in its library using Scan this
              computer.
            </Text>
            <Text style={styles.body}>{model.name}</Text>
            {active ? (
              <>
                <Text accessibilityLiveRegion="polite" style={styles.body}>
                  {snapshot.job?.message}{" "}
                  {snapshot.job?.totalBytes
                    ? `${Math.round((100 * snapshot.job.completedBytes) / snapshot.job.totalBytes)}%`
                    : ""}
                </Text>
                <Button
                  variant="outline"
                  disabled={pending}
                  onPress={() => void act("cancel-pull")}
                >
                  Cancel download
                </Button>
              </>
            ) : completed ? (
              <>
                <Text style={styles.body}>
                  Verified on this computer. Scan to add it to Amble, then use Test for a real reply
                  before Use Model.
                </Text>
                <Button onPress={onScan}>Scan and add model</Button>
              </>
            ) : (
              <>
                {snapshot?.job?.phase === "failed" || snapshot?.job?.phase === "cancelled" ? (
                  <Text accessibilityRole="alert" style={styles.body}>
                    {snapshot.job.message} You can retry.
                  </Text>
                ) : null}
                {review ? (
                  <>
                    <Text style={styles.body}>
                      Download {modelBytes} GiB to the Ollama storage on this computer. Model
                      license: {model.license}. The model comes from the Ollama library; Amble
                      verifies its pinned SHA-256 digest after download.
                    </Text>
                    <Button
                      variant="ghost"
                      onPress={() => void openExternalUrl("https://ollama.com/library/granite4.2")}
                    >
                      View model and license
                    </Button>
                    <Button disabled={pending} onPress={() => void act("pull")}>
                      Download model
                    </Button>
                  </>
                ) : (
                  <Button variant="outline" onPress={() => setReview(true)}>
                    Review model download
                  </Button>
                )}
              </>
            )}
          </>
        ) : (
          <Text style={styles.body}>Checking Ollama…</Text>
        )}
        {error ? (
          <Text accessibilityRole="alert" style={styles.body}>
            {error}
          </Text>
        ) : null}
      </View>
    </SetupCard>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[2] },
  body: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base, lineHeight: 22 },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 20 },
}));
