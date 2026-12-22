import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import Loader from "lucide-react-native/icons/loader";
import Plus from "lucide-react-native/icons/plus";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import type { Theme } from "@/styles/theme";
import { CombinedModelSelector } from "@/components/combined-model-selector";
import { Button } from "@/components/ui/button";
import { Glyph, usePrefersReducedMotion } from "./parts";
import {
  modelSubtitle,
  pickAction,
  pickerProvidersForBot,
  selectorView,
  targetForPick,
  type BotModelStatus,
  type BotPanelCurrentModel,
  type BotPanelModelPicker,
  type BotPanelProvider,
  type BotPanelTarget,
  type BotSwitchState,
} from "./model";
import { styles } from "./styles";

const ThemedSpinner = withUnistyles(LoadingSpinner, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));

// Read at render time, never hoisted: hoisting would freeze the theme at import.
function dotStyle(status: BotModelStatus) {
  switch (status) {
    case "ready":
      return styles.dotReady;
    case "working":
      return styles.dotWorking;
    case "attention":
      return styles.dotAttention;
    default:
      return styles.dotUnavailable;
  }
}

function useStatusLabel() {
  const { t } = useTranslation();
  return useCallback(
    (status: BotModelStatus, override?: string) => {
      if (override?.trim()) return override;
      switch (status) {
        case "ready":
          return t("Ready");
        case "working":
          return t("Working");
        case "attention":
          return t("Needs attention");
        default:
          return t("Unavailable");
      }
    },
    [t],
  );
}

export interface ModelSectionProps {
  model: BotPanelCurrentModel;
  providers: BotPanelProvider[];
  modelPicker: BotPanelModelPicker;
  switchState: BotSwitchState;
  errorMessage?: string;
  compact: boolean;
  onContinueOn?: (keyId: string, modelId: string) => void;
  onSelectModel?: (target: BotPanelTarget) => void;
  onConnectProvider?: () => void;
}

/**
 * The model card is the composer's model picker (`CombinedModelSelector`, over the composer's
 * provider list) with the card as its trigger. A pick under another connection continues this
 * chat there, and the caller asks for consent when it needs to.
 */
export function ModelSection({
  model,
  providers,
  modelPicker,
  switchState,
  errorMessage,
  compact,
  onContinueOn,
  onSelectModel,
  onConnectProvider,
}: ModelSectionProps) {
  const { t } = useTranslation();
  const statusLabel = useStatusLabel();
  const reducedMotion = usePrefersReducedMotion();
  const view = selectorView(switchState, errorMessage, Boolean(onSelectModel));
  const routingReason = t("Amble Routing is set up under Backups, not picked as a model.");
  const unsupportedReason = t("Needs a computer update");
  const pickerProviders = useMemo(
    () =>
      pickerProvidersForBot(modelPicker.providers, {
        currentKeyId: model.keyId,
        currentKeyOnly: view.currentKeyOnly,
        routingReason,
        unsupportedReason,
      }),
    [modelPicker.providers, model.keyId, view.currentKeyOnly, routingReason, unsupportedReason],
  );
  const select = useCallback(
    (keyId: string, modelId: string) => {
      const target = targetForPick(providers, keyId, modelId);
      if (!target) return;
      const action = pickAction(model, target, Boolean(onSelectModel), Boolean(onContinueOn));
      if (action === "select") onSelectModel?.(target);
      else if (action === "continue") onContinueOn?.(target.keyId, target.modelId);
    },
    [model, onContinueOn, onSelectModel, providers],
  );

  const name = t("Model: {{model}}, {{provider}}", {
    model: model.modelLabel,
    provider: modelSubtitle(model),
  });
  // Spinner while pending; a static glyph when the system asks for reduced motion.
  const pendingMark = useMemo(
    () => (reducedMotion ? <Glyph icon={Loader} /> : <ThemedSpinner size="small" />),
    [reducedMotion],
  );

  const renderTrigger = useCallback(
    (input: { isOpen: boolean; hovered: boolean; pressed: boolean }) => (
      <View
        style={[
          styles.selectorRow,
          compact && styles.rowCompact,
          !view.disabled && (input.hovered || input.pressed || input.isOpen) && styles.rowHover,
          view.disabled && styles.rowDisabled,
        ]}
        accessibilityLabel={view.pending ? t("Switching...") : name}
        testID="bot-panel-model-selector"
      >
        <View style={styles.modelHead}>
          <Text style={styles.modelName} numberOfLines={1} ellipsizeMode="tail">
            {model.modelLabel}
          </Text>
          <Text style={styles.modelProvider} numberOfLines={1} ellipsizeMode="tail">
            {modelSubtitle(model)}
          </Text>
        </View>
        {view.pending ? (
          <View style={styles.statusPill} testID="bot-panel-model-status">
            {pendingMark}
            <Text style={styles.statusText}>{t("Switching...")}</Text>
          </View>
        ) : (
          <View style={styles.statusPill} testID="bot-panel-model-status">
            <View style={[styles.dot, dotStyle(model.status)]} />
            <Text style={styles.statusText} numberOfLines={1}>
              {statusLabel(model.status, model.statusLabel)}
            </Text>
          </View>
        )}
        {view.disabled ? null : <Glyph icon={input.isOpen ? ChevronUp : ChevronDown} />}
      </View>
    ),
    [compact, model, name, pendingMark, statusLabel, t, view.disabled, view.pending],
  );

  return (
    <>
      <View style={styles.card}>
        <CombinedModelSelector
          serverId={modelPicker.serverId}
          providers={pickerProviders}
          selectedProvider={model.keyId}
          selectedModel={model.modelId}
          onSelect={select}
          onOpen={modelPicker.onOpen}
          isLoading={modelPicker.isLoading}
          disabled={view.disabled}
          renderTrigger={renderTrigger}
          triggerFill
          desktopPlacement="bottom-start"
        />
      </View>

      {onConnectProvider ? (
        <Button
          variant="ghost"
          size={compact ? "md" : "sm"}
          leftIcon={Plus}
          onPress={onConnectProvider}
          testID="bot-panel-connect-provider"
        >
          {t("Connect a provider")}
        </Button>
      ) : null}

      {view.unsupported ? (
        <View style={styles.messageRow}>
          <View style={styles.messageIcon}>
            <Glyph icon={CircleAlert} />
          </View>
          <Text style={styles.mutedFill} testID="bot-panel-switch-unsupported">
            {t("This computer needs an update to switch provider in a chat.")}
          </Text>
        </View>
      ) : null}

      {view.showError ? (
        <View style={styles.messageRow} role="alert">
          <View style={styles.messageIcon}>
            <Glyph icon={CircleAlert} tone="danger" />
          </View>
          <Text style={styles.errorText} testID="bot-panel-switch-error">
            {errorMessage}
          </Text>
        </View>
      ) : null}
    </>
  );
}
