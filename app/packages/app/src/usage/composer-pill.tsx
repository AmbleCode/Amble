// Modified by Amble: retain the composer entry while using the scoped usage details.
import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useAppSettings } from "@/hooks/use-settings";
import {
  ContextWindowMeter,
  type ContextWindowMeterProps,
} from "@/components/context-window-meter";
import { useAgentUsageDetails } from "./queries";
import { composerAccountUsage, type ComposerUsageTracking } from "./composer-tracking";

interface ComposerIndicatorProps {
  serverId: string;
  agentId: string;
  context?: ContextWindowMeterProps;
}

const defaultWindows: Readonly<Record<string, string>> = {};

/** Keep the meter mounted when tracking changes so an open sheet and draft survive. */
export function UsageComposerPill(props: ComposerIndicatorProps) {
  const { settings, updateSettings } = useAppSettings();
  const indicatorMode = settings.composerIndicatorMode;
  const windows = settings.usage.composerWindows ?? defaultWindows;
  const view = useAgentUsageDetails(props.serverId, props.agentId, indicatorMode !== "context");
  const accountUsage = useMemo(
    () => composerAccountUsage(indicatorMode === "context" ? { kind: "none" } : view, windows),
    [indicatorMode, view, windows],
  );
  const selectContext = useCallback(() => {
    void updateSettings({ composerIndicatorMode: "context" });
  }, [updateSettings]);
  const selectWindow = useCallback(
    (sourceId: string, windowId: string) => {
      void updateSettings((current) => ({
        composerIndicatorMode:
          current.composerIndicatorMode === "context"
            ? "context-and-usage"
            : current.composerIndicatorMode,
        usage: {
          ...current.usage,
          composerWindows: { ...current.usage.composerWindows, [sourceId]: windowId },
        },
      }));
    },
    [updateSettings],
  );
  const tracking = useMemo<ComposerUsageTracking>(
    () => ({ contextSelected: indicatorMode === "context", windows, selectContext, selectWindow }),
    [indicatorMode, windows, selectContext, selectWindow],
  );
  return (
    <View testID="usage-composer-pill" style={styles.pill}>
      <ContextWindowMeter
        maxTokens={props.context?.maxTokens ?? null}
        usedTokens={props.context?.usedTokens ?? null}
        {...props.context}
        serverId={props.serverId}
        agentId={props.agentId}
        showPercentage={false}
        indicatorMode={indicatorMode}
        accountUsage={accountUsage}
        tracking={tracking}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  pill: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
}));
