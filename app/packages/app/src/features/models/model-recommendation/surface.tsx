import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { LocalModelDiagnostic } from "@getpaseo/protocol/local-model-catalog";
import type {
  LocalModelGraphics,
  LocalModelRecommendationResult,
} from "@getpaseo/protocol/local-model-recommendation";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { useHostFeature } from "@/runtime/host-features";
import { openExternalUrl } from "@/utils/open-external-url";
import {
  createModelRecommendationModel,
  recommendationRefreshDelay,
  type ModelRecommendationClient,
} from "./model";

export interface ModelRecommendationSectionProps {
  serverId?: string | null;
  client: ModelRecommendationClient;
  /** Opens the existing provider setup when no local model fits. Optional. */
  onOpenProviders?: () => void;
  /** Reports what this section is showing, so a host sheet can decide what is primary. */
  onKindChange?: (kind: RecommendationKind) => void;
  /** One-line presentation for a sheet that already explains the situation. */
  compact?: boolean;
}

export type RecommendationKind = "local" | "remote" | "error" | "none";

/** A sheet that presents this as its primary path frames it like its other paths. */
function sectionStyle(compact: boolean) {
  return compact ? [settingsStyles.card, styles.frame] : styles.section;
}

function formatGigabytes(bytes: number): string {
  return `${(bytes / 1e9).toFixed(1)} GB`;
}

/** Card memory is sold in binary gigabytes. */
function formatGraphicsMemory(bytes: number): string {
  return `${Math.round((bytes / 1024 ** 3) * 10) / 10} GB`;
}

function modelLabel(fit: LocalModelRecommendationResult["recommendations"][number]): string {
  return `${fit.model.family} ${fit.model.tier} · ${fit.model.quantization}`;
}

/**
 * Hardware-aware local-model fit composed into the existing Local Models sheet. The host
 * measures its own memory/CPU; the section shows the best approved artifact that fits, or a
 * configured remote provider when no local model makes sense. It never downloads a model.
 */
export function ModelRecommendationSection({
  serverId,
  client,
  onOpenProviders,
  onKindChange,
  compact = false,
}: ModelRecommendationSectionProps) {
  const supported = useHostFeature(serverId, "localModelRecommendation");
  const recommendLocalModel = client.recommendLocalModel;
  const [model] = useState(() => createModelRecommendationModel(client));
  const automaticRefreshPending = useRef(false);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const checkAgain = useCallback(() => {
    void model.refresh();
  }, [model]);

  useEffect(() => {
    if (!supported || !recommendLocalModel) return;
    void model.start();
    return () => model.close();
  }, [model, supported, recommendLocalModel]);

  // Schedule: while the sheet stays open, refresh once the host's cached result expires.
  // Only a ready result carries a real expiry; a diagnostic result must not auto-retry.
  const expiresAt = state.phase === "ready" ? state.result?.expiresAt : undefined;
  const generatedAt = state.phase === "ready" ? state.result?.generatedAt : undefined;
  useEffect(() => {
    const delay = recommendationRefreshDelay(state.phase, expiresAt, Date.now());
    if (!supported || delay === undefined) return;
    // A host with stale cached timestamps or a clock behind this device can keep
    // returning an already-expired result. Try once, then keep it usable until an
    // explicit retry or a result with a future expiry restores normal scheduling.
    if (delay === 0 && automaticRefreshPending.current) return;
    automaticRefreshPending.current = false;
    const timer = setTimeout(() => {
      automaticRefreshPending.current = true;
      void model.refresh();
    }, delay);
    return () => clearTimeout(timer);
  }, [model, supported, expiresAt, generatedAt, state.phase]);

  let kind: RecommendationKind = "none";
  if (supported && recommendLocalModel && state.phase !== "idle" && state.phase !== "loading") {
    if (state.phase === "error" || !state.result) kind = "error";
    else if (state.result.fallback === "remote" || state.result.recommendations.length === 0)
      kind = "remote";
    else kind = "local";
  }
  useEffect(() => {
    onKindChange?.(kind);
  }, [kind, onKindChange]);

  if (kind === "none") return null;
  if (kind === "error" || !state.result) {
    return (
      <RecommendationError
        diagnostic={state.diagnostic}
        onCheckAgain={checkAgain}
        compact={compact}
      />
    );
  }
  const remote = state.result.fallback === "remote" || state.result.recommendations.length === 0;
  const recommendation = remote ? (
    <RemoteFallback
      result={state.result}
      onOpenProviders={onOpenProviders}
      onCheckAgain={checkAgain}
      compact={compact}
    />
  ) : (
    <LocalRecommendation result={state.result} compact={compact} />
  );
  const { graphics } = state.result;
  if (!graphics) return recommendation;
  return (
    <View style={styles.section}>
      {recommendation}
      <GraphicsFit graphics={graphics} compact={compact} />
    </View>
  );
}

function GraphicsFit({ graphics, compact }: { graphics: LocalModelGraphics; compact: boolean }) {
  const { gpus, memoryBytes, fits } = graphics;
  // The largest card is the one the estimate is made against.
  const card = gpus.find((gpu) => gpu.memoryBytes === memoryBytes) ?? gpus[0];
  const fitting = fits.filter((fit) => fit.fits).map((fit) => fit.label);
  const larger = fits.filter((fit) => !fit.fits).map((fit) => fit.label);
  return (
    <View style={sectionStyle(compact)} testID="model-recommendation-graphics">
      <Text style={styles.heading}>Graphics card fit (estimate)</Text>
      {memoryBytes && card ? (
        <>
          <Text style={styles.body}>
            {card.name} · {formatGraphicsMemory(memoryBytes)} graphics memory
          </Text>
          <Text style={styles.muted}>
            Fits: {fitting.length > 0 ? fitting.join(", ") : "none of the models checked"}
          </Text>
          {larger.length > 0 ? (
            <Text style={styles.muted}>
              Larger than graphics memory, so likely slower: {larger.join(", ")}
            </Text>
          ) : null}
        </>
      ) : (
        <Text style={styles.body}>
          {card ? `${card.name} · graphics memory unknown` : "Graphics memory unknown"}
        </Text>
      )}
    </View>
  );
}

function RecommendationError({
  diagnostic,
  onCheckAgain,
  compact,
}: {
  diagnostic?: LocalModelDiagnostic;
  onCheckAgain: () => void;
  compact: boolean;
}) {
  return (
    <View
      style={sectionStyle(compact)}
      testID="model-recommendation-section"
      accessibilityRole="alert"
    >
      <Text style={styles.body}>
        {diagnostic?.message ?? "We couldn't check this computer's hardware."}
      </Text>
      {diagnostic ? (
        <Text selectable style={styles.muted}>
          {diagnostic.code}
        </Text>
      ) : null}
      <Button variant="ghost" onPress={onCheckAgain}>
        Check again
      </Button>
    </View>
  );
}

function RemoteFallback({
  result,
  onOpenProviders,
  onCheckAgain,
  compact,
}: {
  result: LocalModelRecommendationResult;
  onOpenProviders?: () => void;
  onCheckAgain: () => void;
  compact: boolean;
}) {
  const { budget, remoteSuggestion } = result;
  return (
    <View style={sectionStyle(compact)} testID="model-recommendation-section">
      <Text style={styles.heading}>A local model may be too slow on this computer</Text>
      <Text style={styles.body}>
        Only {formatGigabytes(budget.budgetBytes)} is available for running a model here.
      </Text>
      {remoteSuggestion ? (
        <Text style={styles.body}>
          Use {remoteSuggestion.label}, which is already set up on this computer, or add a cloud
          provider.
        </Text>
      ) : (
        <Text style={styles.body}>
          Connect a cloud provider to keep working, or close other apps and check again.
        </Text>
      )}
      {onOpenProviders ? (
        <Button
          variant="outline"
          onPress={onOpenProviders}
          testID="model-recommendation-provider-setup"
        >
          Set up a provider
        </Button>
      ) : null}
      <Button variant="ghost" onPress={onCheckAgain}>
        Check again
      </Button>
    </View>
  );
}

function LocalRecommendation({
  result,
  compact,
}: {
  result: LocalModelRecommendationResult;
  compact: boolean;
}) {
  const { budget, recommendations } = result;
  const top = recommendations[0];
  if (!top) return null;
  const alternatives = recommendations.slice(1, 4);
  const referenceUrl = top.model.referenceUrl;
  return (
    <View style={sectionStyle(compact)} testID="model-recommendation-section">
      <Text style={styles.heading}>Recommended for this computer</Text>
      <Text style={styles.name}>{modelLabel(top)}</Text>
      {compact ? (
        <Text style={styles.muted}>
          About {formatGigabytes(top.model.estimatedWorkingSetBytes)} · fits your{" "}
          {formatGigabytes(budget.budgetBytes)} memory budget (estimate)
        </Text>
      ) : (
        <Text style={styles.body}>
          Needs about {formatGigabytes(top.model.estimatedWorkingSetBytes)} and fits your{" "}
          {formatGigabytes(budget.budgetBytes)} model memory budget.
        </Text>
      )}
      {top.installedModelId ? (
        <Text style={styles.muted}>Already installed as {top.installedModelId}.</Text>
      ) : null}
      {alternatives.length > 0 ? (
        <Text style={styles.muted}>
          Also fits: {alternatives.map((fit) => modelLabel(fit)).join(", ")}
        </Text>
      ) : null}
      {compact ? null : (
        <Text style={styles.muted}>
          Sizes are estimates until Amble benchmarks this computer. Get the model in your local
          model app, then scan again.
        </Text>
      )}
      {referenceUrl ? <ViewModelButton referenceUrl={referenceUrl} /> : null}
    </View>
  );
}

function ViewModelButton({ referenceUrl }: { referenceUrl: string }) {
  const open = useCallback(() => {
    void openExternalUrl(referenceUrl).catch(() => undefined);
  }, [referenceUrl]);
  return (
    <Button variant="outline" onPress={open}>
      View model
    </Button>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[3] },
  frame: { gap: theme.spacing[2], padding: theme.spacing[4] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  body: { color: theme.colors.foreground, fontSize: theme.fontSize.base, lineHeight: 22 },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 20 },
}));
