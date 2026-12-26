import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import Network from "lucide-react-native/icons/network";
import Search from "lucide-react-native/icons/search";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type {
  LocalModelConnection,
  LocalModelProvider,
} from "@getpaseo/protocol/local-model-catalog";
import type { ModelServerDiscoveryCandidate } from "@getpaseo/protocol/model-server-discovery";
import { Button } from "@/components/ui/button";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { ICON_SIZE } from "@/styles/theme";
import { useHostFeature } from "@/runtime/host-features";
import { createModelDiscoveryModel, discoveryAddressFor } from "./model";
import type { ModelDiscoveryClient, LocalModelsConnectClient } from "./model";

const providerNames: Record<LocalModelProvider, string> = {
  ollama: "Ollama",
  lmstudio: "LM Studio",
  llamacpp: "llama.cpp",
  openai: "OpenAI-compatible server",
};
const NetworkIcon = withUnistyles(Network, mutedIconColorMapping);

export interface ModelDiscoverySectionProps {
  serverId?: string | null;
  client: LocalModelsConnectClient & Partial<ModelDiscoveryClient>;
  /** Hands a chosen candidate to the existing local-models connect path; never saves. */
  onChoose: (connection: LocalModelConnection) => void | Promise<void>;
  /** Refreshes the connected computer's local catalog alongside the explicit network scan. */
  onScan?: () => void | Promise<unknown>;
  /** The host sheet already titles and describes this search, so only the controls show. */
  bare?: boolean;
}

function scanLabelKey(scanning: boolean, phase: string): string {
  if (scanning) return "modelDiscovery.searchingAction";
  return phase === "idle" ? "modelDiscovery.search" : "modelDiscovery.scanAgain";
}

/** Bounded, opt-in LAN search composed inside the existing Local Models sheet. */
export function ModelDiscoverySection({
  serverId,
  client,
  onChoose,
  onScan,
  bare = false,
}: ModelDiscoverySectionProps) {
  const { t } = useTranslation();
  const supported = useHostFeature(serverId, "modelServerDiscovery");
  const discoverModelServers = client.discoverModelServers;
  const [model] = useState(() =>
    createModelDiscoveryModel({
      discovery: {
        discoverModelServers: (options) =>
          discoverModelServers
            ? discoverModelServers(options)
            : Promise.reject(new Error("MODEL_DISCOVERY_HOST_UNAVAILABLE")),
      },
      localModels: client,
    }),
  );
  const [localScanPending, setLocalScanPending] = useState(false);
  const [localScanError, setLocalScanError] = useState(false);
  const mounted = useRef(true);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  useEffect(
    () => () => {
      mounted.current = false;
      model.close();
    },
    [model],
  );
  const scan = useCallback(() => {
    if (state.phase === "scanning" || localScanPending) return;
    setLocalScanError(false);
    setLocalScanPending(true);
    void Promise.allSettled([
      model.scan({ lan: true, loopback: true, mdns: true }),
      Promise.resolve().then(() => onScan?.()),
    ])
      .then((results) => {
        if (mounted.current && onScan) setLocalScanError(results[1]?.status === "rejected");
        return undefined;
      })
      .finally(() => {
        if (mounted.current) setLocalScanPending(false);
      });
  }, [localScanPending, model, onScan, state.phase]);
  const choose = useCallback(
    (candidate: ModelServerDiscoveryCandidate) => {
      void onChoose({
        address: discoveryAddressFor(candidate),
        provider: candidate.provider,
      });
    },
    [onChoose],
  );

  if (!supported || !discoverModelServers) return null;
  const scanning = state.phase === "scanning" || localScanPending;
  const scanLabel = scanLabelKey(scanning, state.phase);
  return (
    <View style={styles.section} testID="model-discovery-section">
      {bare ? null : (
        <>
          <View style={styles.headingRow}>
            <NetworkIcon size={ICON_SIZE.lg} />
            <Text style={styles.heading}>{t("modelDiscovery.title")}</Text>
          </View>
          <Text style={styles.body}>{t("modelDiscovery.description")}</Text>
        </>
      )}
      <Button
        style={styles.scan}
        variant={bare ? "outline" : "default"}
        leftIcon={Search}
        disabled={scanning}
        onPress={scan}
        testID="model-discovery-scan"
      >
        {t(scanLabel)}
      </Button>

      {scanning ? (
        <View accessibilityLiveRegion="polite">
          <Text style={styles.body}>{t("modelDiscovery.searching")}</Text>
          <Text style={styles.muted}>{t("modelDiscovery.searchingHint")}</Text>
        </View>
      ) : null}

      {localScanError ? (
        <View accessibilityRole="alert">
          <Text style={styles.body}>{t("modelDiscovery.localScanFailed")}</Text>
        </View>
      ) : null}

      {state.phase === "error" ? (
        <View accessibilityRole="alert">
          <Text style={styles.heading}>{t("modelDiscovery.errorTitle")}</Text>
          <Text style={styles.body}>{t("modelDiscovery.errorDescription")}</Text>
          {state.diagnostic ? (
            <Text selectable style={styles.muted}>
              {state.diagnostic.code}
            </Text>
          ) : null}
        </View>
      ) : null}

      {state.phase === "ready" && state.deadlineReached ? (
        <View accessibilityRole="alert">
          <Text style={styles.body}>{t("modelDiscovery.timeoutTitle")}</Text>
          <Text style={styles.muted}>{t("modelDiscovery.timeoutDescription")}</Text>
        </View>
      ) : null}

      {state.phase === "ready" && state.candidates.length === 0 && !state.deadlineReached ? (
        <View>
          <Text style={styles.heading}>{t("modelDiscovery.emptyTitle")}</Text>
          <Text style={styles.body}>{t("modelDiscovery.emptyDescription")}</Text>
        </View>
      ) : null}

      {state.phase === "ready" && state.candidates.length > 0 ? (
        <View style={styles.section} testID="model-discovery-results">
          <Text style={styles.heading}>
            {t("modelDiscovery.resultsTitle", { count: state.candidates.length })}
          </Text>
          {state.candidates.map((candidate) => (
            <CandidateRow key={candidate.id} candidate={candidate} onChoose={choose} />
          ))}
          <Text style={styles.muted}>
            {t("modelDiscovery.scannedHosts", { count: state.scannedHosts })}
          </Text>
          {state.truncated ? (
            <Text style={styles.muted}>{t("modelDiscovery.truncated")}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function CandidateRow({
  candidate,
  onChoose,
}: {
  candidate: ModelServerDiscoveryCandidate;
  onChoose: (candidate: ModelServerDiscoveryCandidate) => void;
}) {
  const { t } = useTranslation();
  const choose = useCallback(() => onChoose(candidate), [candidate, onChoose]);
  return (
    <View style={styles.row} testID={`model-discovery-${candidate.id}`}>
      <View style={styles.rowText}>
        <Text style={styles.name}>{candidate.address}</Text>
        <Text style={styles.muted}>
          {providerNames[candidate.provider]} · {t(`modelDiscovery.source.${candidate.source}`)} ·{" "}
          {t(`modelDiscovery.location.${candidate.location}`)}
        </Text>
        <Text style={styles.muted}>
          {t(`modelDiscovery.status.${candidate.status}`)}
          {candidate.modelCount > 0
            ? ` · ${t("modelDiscovery.modelCount", { count: candidate.modelCount })}`
            : ""}
        </Text>
      </View>
      <Button
        size="sm"
        variant="outline"
        accessibilityLabel={t("modelDiscovery.useAccessibility", { address: candidate.address })}
        onPress={choose}
        testID={`model-discovery-use-${candidate.id}`}
      >
        {t("modelDiscovery.use")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[3] },
  headingRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  scan: { alignSelf: "flex-start", maxWidth: "100%" },
  heading: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  body: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base, lineHeight: 22 },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 20 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  rowText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
}));
