import { useCallback, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import Monitor from "lucide-react-native/icons/monitor";
import type { HostPlatform } from "@getpaseo/protocol/host-directory";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { resolveHostPlatformIcon } from "@/components/icons/platform-mark-icons";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useSessionStore } from "@/stores/session-store";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useHostFeature } from "@/runtime/host-features";
import { LocalModelsSheet } from "@/features/models/local-models";
import type { RemoteComputerState, RemoteComputerSummary } from "./computer-cards";
import { DisclosureRow } from "./disclosure";
import { RemoteModelSelector } from "./model-selector";
import { MAX_REMOTE_MODEL_SELECTIONS } from "./selection";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import type { RemoteProviderRef } from "./provider-groups";
import { describeRemoteAgentTools } from "./agent-tools";

const ThemedComputerMark = withUnistyles(
  ({ platform, color }: { platform?: HostPlatform | null; color: string }) => {
    const Icon = resolveHostPlatformIcon(platform, Monitor);
    return <Icon size={20} color={color} />;
  },
  (theme) => ({ color: theme.colors.foreground }),
);

function SourceLocalModelsAction({
  serverId,
  computerLabel,
}: {
  serverId: string;
  computerLabel: string;
}) {
  const supported = useHostFeature(serverId, "localModelCatalog");
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const { refresh } = useProvidersSnapshot(serverId, { enabled: false });
  const [open, setOpen] = useState(false);
  const handleOpen = useCallback(() => setOpen(true), []);
  const handleClose = useCallback(() => setOpen(false), []);
  const handleSelect = useCallback(
    async (provider: string) => {
      await refresh([provider]);
    },
    [refresh],
  );
  if (!supported || !canManage) return null;
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        onPress={handleOpen}
        accessibilityLabel={`Find local models on ${computerLabel}`}
      >
        Find local models on {computerLabel}
      </Button>
      {open ? (
        <LocalModelsSheet
          key={serverId}
          serverId={serverId}
          onSelect={handleSelect}
          onClose={handleClose}
        />
      ) : null}
    </>
  );
}

function ProviderDetailGroup({
  testID,
  title,
  lines,
}: {
  testID: string;
  title: string;
  lines: readonly string[];
}) {
  if (lines.length === 0) return null;
  return (
    <View style={styles.detailGroup} testID={testID}>
      <Text style={styles.detailGroupLabel}>{title}</Text>
      {lines.map((line) => (
        <Text key={line} style={settingsStyles.rowHint} numberOfLines={1} accessibilityLabel={line}>
          {line}
        </Text>
      ))}
    </View>
  );
}

/**
 * One other computer: what state it is in, what it can offer, and where to look
 * when it cannot. Its counts come from the same rule the model browser uses, so
 * the summary and the browser never disagree.
 */
export function RemoteComputerCard({
  serverId,
  label,
  platform,
  online,
  supported,
  summary,
  state,
  providers,
  refsByProviderId,
  selectedKeys,
  selectedCount,
  selectedModelCount,
  saving,
  onToggleModel,
  borrowedFailure,
  terminalToolsAvailable,
  children,
}: {
  serverId: string;
  label: string;
  platform?: HostPlatform | null;
  online: boolean;
  supported: boolean;
  summary: RemoteComputerSummary;
  state: RemoteComputerState;
  providers: ProviderSelectorProvider[];
  refsByProviderId: Map<string, RemoteProviderRef>;
  selectedKeys: ReadonlySet<string>;
  selectedCount: number;
  selectedModelCount: number;
  saving: boolean;
  borrowedFailure?: string;
  terminalToolsAvailable?: boolean;
  children?: ReactNode;
  onToggleModel: (
    refsByProviderId: ReadonlyMap<string, RemoteProviderRef>,
    providerId: string,
    modelId: string,
  ) => void;
}) {
  const isCompact = useIsCompactFormFactor();
  const handleToggle = useCallback(
    (providerId: string, modelId: string) => onToggleModel(refsByProviderId, providerId, modelId),
    [onToggleModel, refsByProviderId],
  );
  return (
    <View style={settingsStyles.card} testID={`remote-model-source-${serverId}`}>
      <View style={[settingsStyles.row, isCompact ? styles.cardStacked : null]}>
        <View style={styles.body}>
          <View style={styles.header}>
            <View style={styles.icon} testID={`remote-model-source-icon-${serverId}`}>
              <ThemedComputerMark platform={platform} />
            </View>
            <Text
              style={[settingsStyles.rowTitle, styles.name]}
              numberOfLines={1}
              accessibilityLabel={label}
            >
              {label}
            </Text>
            {/* The state belongs with the name it describes; the action keeps the
                far rail to itself. */}
            <View style={styles.pill}>
              <StatusBadge label={state.label} variant={state.tone} />
            </View>
          </View>
          <Text style={settingsStyles.rowHint}>{state.hint || summary.summary}</Text>
          {borrowedFailure ? <Text style={settingsStyles.rowError}>{borrowedFailure}</Text> : null}
        </View>
        {state.canChooseModels ? (
          <View style={isCompact ? styles.chooseBlock : styles.chooseArea}>
            <Text style={settingsStyles.rowHint}>
              {describeRemoteAgentTools(terminalToolsAvailable)}
            </Text>
            <Text style={settingsStyles.rowHint}>
              Keep this app connected to both computers while an agent runs.
            </Text>
            <RemoteModelSelector
              providers={providers}
              selectedKeys={selectedKeys}
              selectedCount={selectedCount}
              maxSelections={MAX_REMOTE_MODEL_SELECTIONS}
              appearance="button"
              block={isCompact}
              triggerLabel="Choose models"
              accessibilityLabel={`Choose models from ${label}`}
              testID={`remote-models-selector-${serverId}`}
              disabled={saving}
              onToggle={handleToggle}
            />
          </View>
        ) : null}
      </View>
      {selectedModelCount > 0 ? (
        <View testID={`remote-model-selected-${serverId}`}>
          <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
            <Text style={settingsStyles.rowTitle}>Chosen models ({selectedModelCount})</Text>
          </View>
          {children}
        </View>
      ) : null}
      {online && supported ? (
        <View style={settingsStyles.rowBorder}>
          <DisclosureRow title="Details" testID={`remote-model-details-${serverId}`}>
            <View style={styles.details}>
              <ProviderDetailGroup
                testID={`remote-model-detail-ready-${serverId}`}
                title="Ready to share"
                lines={summary.readyProviders.map(
                  (provider) =>
                    `${provider.label} · ${provider.modelCount} ${
                      provider.modelCount === 1 ? "model" : "models"
                    }`,
                )}
              />
              <ProviderDetailGroup
                testID={`remote-model-detail-blocked-${serverId}`}
                title="Not shareable yet"
                lines={summary.blockedGroups.map((group) => group.text)}
              />
              <ProviderDetailGroup
                testID={`remote-model-detail-off-${serverId}`}
                title={`Turned off on ${label}`}
                lines={
                  summary.turnedOffLabels.length > 0 ? [summary.turnedOffLabels.join(", ")] : []
                }
              />
              <View style={styles.detailAction}>
                <SourceLocalModelsAction serverId={serverId} computerLabel={label} />
              </View>
            </View>
          </DisclosureRow>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // Compact stacks the card so "Choose models" takes the full width under the summary.
  cardStacked: { flexDirection: "column", alignItems: "stretch", gap: theme.spacing[3] },
  body: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  header: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  icon: { width: 20, alignItems: "center" },
  // The name yields to a long computer name; the pill never does.
  name: { flexShrink: 1, minWidth: 0 },
  pill: { flexShrink: 0 },
  chooseBlock: { width: "100%" },
  chooseArea: { maxWidth: 320, gap: theme.spacing[1], alignItems: "flex-start" },
  details: { gap: theme.spacing[3] },
  detailGroup: { gap: theme.spacing[1] },
  detailGroupLabel: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  // The button's own horizontal padding is pulled back so its label sits on the
  // same rail as the group labels above it; the target still extends outward.
  detailAction: { alignItems: "flex-start", marginLeft: -theme.spacing[3] },
}));
