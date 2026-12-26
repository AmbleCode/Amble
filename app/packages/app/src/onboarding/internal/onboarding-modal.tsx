// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import X from "lucide-react-native/icons/x";
import {
  AdaptiveModalSheet,
  SheetFooter,
  SheetHeaderIconButton,
} from "@/components/adaptive-modal-sheet";
import { FlatCardsContext } from "@/components/settings/flat-cards";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButtonChromeProvider } from "@/components/ui/icon-button-chrome";
import { ScrollView } from "@/components/ui/scroll-view";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { useProjectSuggestions, type ProjectSuggestionsController } from "@/project-suggestions";
import type { Theme } from "@/styles/theme";
import { useDeviceNameSetup, type DeviceNameSetupController } from "./device-name-setup";
import type { OnboardingModel, OnboardingState, OnboardingStepId } from "./model";
import { useOrchestrationSetup, type OrchestrationSetupController } from "./orchestration-setup";
import {
  usePluginsSetup,
  type PluginsSetupController,
} from "@/features/plugin-inventory/complimentary-plugins";
import { SETUP_CARD_FRAME } from "./setup-card";
import { OnboardingStepContent } from "./steps";

type OpenState = Extract<OnboardingState, { status: "open" }>;

const ThemedChevronDown = withUnistyles(ChevronDown);
const mutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export function OnboardingModal({ model, state }: { model: OnboardingModel; state: OpenState }) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const step = state.steps[state.stepIndex];
  const isFirst = state.stepIndex === 0;
  const isLast = state.stepIndex === state.steps.length - 1;
  // Held here so Continue can add the checked folders; reading history from the first step means
  // the Projects step rarely waits.
  const projectSuggestions = useProjectSuggestions(state.serverId);
  const { addChecked } = projectSuggestions;
  const orchestration = useOrchestrationSetup(state.serverId);
  const { apply: applyOrchestration } = orchestration;
  const plugins = usePluginsSetup(state.serverId);
  const { apply: applyPlugins } = plugins;
  const deviceName = useDeviceNameSetup(state.serverId);
  const { save: saveDeviceName, discard: discardDeviceName } = deviceName;
  const isLocalHost = useIsLocalDaemon(state.serverId);

  const handleComplete = useCallback(() => {
    void model.complete();
  }, [model]);
  const handleBack = useCallback(() => model.back(), [model]);
  const { visit } = state;
  // A step's own work runs before it moves on; from the last step, moving on finishes setup.
  const handleAdvance = useCallback(() => model.next(visit), [model, visit]);
  const handleAddSuggestions = useCallback(() => {
    void (async () => {
      if (await addChecked()) handleAdvance();
    })();
  }, [addChecked, handleAdvance]);
  const handleApplyOrchestration = useCallback(() => {
    void (async () => {
      if (await applyOrchestration()) handleAdvance();
    })();
  }, [applyOrchestration, handleAdvance]);
  const handleApplyPlugins = useCallback(() => {
    void (async () => {
      if (await applyPlugins()) handleAdvance();
    })();
  }, [applyPlugins, handleAdvance]);
  const handleSaveDeviceName = useCallback(() => {
    void (async () => {
      if (await saveDeviceName()) handleAdvance();
    })();
  }, [saveDeviceName, handleAdvance]);
  const handleKeepDeviceName = useCallback(() => {
    discardDeviceName();
    handleAdvance();
  }, [discardDeviceName, handleAdvance]);
  const primary = usePrimaryAction({
    step,
    isLast,
    projectSuggestions,
    orchestration,
    plugins,
    deviceName,
    onSaveDeviceName: handleSaveDeviceName,
    onAdvance: handleAdvance,
    onAddSuggestions: handleAddSuggestions,
    onApplyOrchestration: handleApplyOrchestration,
    onApplyPlugins: handleApplyPlugins,
  });

  const counter = t("setupWalkthrough.stepCount", {
    current: state.stepIndex + 1,
    total: state.steps.length,
  });
  const gutter = isCompact ? styles.gutterCompact : styles.gutter;
  const progressFill = useMemo(
    () => [
      styles.progressFill,
      { width: `${((state.stepIndex + 1) / state.steps.length) * 100}%` as const },
    ],
    [state.stepIndex, state.steps.length],
  );
  let stepTitle: string;
  let stepDescription: string;
  if (step === "device") {
    stepTitle = isLocalHost
      ? t("setupWalkthrough.deviceName.titleDevice")
      : t("setupWalkthrough.deviceName.titleComputer");
    stepDescription = t("setupWalkthrough.deviceName.description");
  } else {
    stepTitle = t(`onboarding.setup.steps.${step}.title`);
    stepDescription = t(`onboarding.setup.steps.${step}.description`);
  }

  // The sheet draws no header, so the whole window is one column. The desktop card floats its own
  // close button; the compact sheet's sits in this header.
  return (
    <AdaptiveModalSheet
      visible
      ambientTint
      onClose={handleComplete}
      scrollable={false}
      snapPoints={SETUP_CARD_FRAME.snapPoints}
      desktopMaxWidth={SETUP_CARD_FRAME.desktopMaxWidth}
      desktopHeight={SETUP_CARD_FRAME.desktopHeight}
      contentStyle={styles.content}
      testID="onboarding-modal"
    >
      <View style={styles.body}>
        <View style={gutter}>
          <View style={styles.column}>
            <View style={isCompact ? styles.headerCompact : styles.header}>
              <Text style={styles.heading} numberOfLines={1}>
                {t("setupWalkthrough.heading")}
              </Text>
              {isCompact ? (
                <Text style={styles.counter}>{counter}</Text>
              ) : (
                <StepMenu state={state} counter={counter} onSelect={model.goTo} />
              )}
              {isCompact ? (
                <IconButtonChromeProvider value="header-island">
                  <SheetHeaderIconButton
                    icon={X}
                    label={t("common.actions.close")}
                    onPress={handleComplete}
                  />
                </IconButtonChromeProvider>
              ) : null}
            </View>
            <View style={styles.progressTrack}>
              <View style={progressFill} />
            </View>
          </View>
        </View>
        <ScrollView style={styles.scroll}>
          {/* Padding lives on a wrapper: the ScrollView's contentContainerStyle skips Unistyles. */}
          <View style={gutter}>
            <View style={styles.stepBody}>
              <View style={styles.stepHeader}>
                <Text style={styles.stepTitle} accessibilityRole="header">
                  {stepTitle}
                </Text>
                <Text style={styles.stepDescription}>{stepDescription}</Text>
              </View>
              <FlatCardsContext.Provider value>
                <OnboardingStepContent
                  step={step}
                  serverId={state.serverId}
                  projectSuggestions={projectSuggestions}
                  orchestration={orchestration}
                  plugins={plugins}
                  deviceName={deviceName}
                  onSaveDeviceName={handleSaveDeviceName}
                  onKeepDeviceName={isCompact ? handleKeepDeviceName : undefined}
                />
              </FlatCardsContext.Provider>
            </View>
          </View>
        </ScrollView>
        <View style={gutter}>
          <View style={styles.column}>
            <SheetFooter style={styles.footer}>
              <View>
                {isLast ? null : (
                  <Button variant="ghost" onPress={handleComplete}>
                    {t("onboarding.setup.skip")}
                  </Button>
                )}
              </View>
              <View style={styles.footerActions}>
                {isFirst ? null : (
                  <Button variant="ghost" onPress={handleBack}>
                    {t("common.actions.back")}
                  </Button>
                )}
                {step === "device" && !isCompact ? (
                  <Button
                    variant="ghost"
                    onPress={handleKeepDeviceName}
                    disabled={deviceName.isSaving}
                  >
                    {t("setupWalkthrough.deviceName.keep")}
                  </Button>
                ) : null}
                <Button
                  variant="default"
                  shape="round"
                  onPress={primary.onPress}
                  loading={primary.busy}
                  disabled={primary.disabled}
                >
                  {primary.label}
                </Button>
              </View>
            </SheetFooter>
          </View>
        </View>
      </View>
    </AdaptiveModalSheet>
  );
}

/**
 * The footer's main button. On Projects, with folders checked, it adds them and moves on only once
 * every one was added. On Orchestration it applies the switches and moves on once they all took.
 * Otherwise it moves on. Moving on from the last step finishes setup, so that step's work still
 * runs first; Orchestration is last in the compact layout.
 */
function usePrimaryAction(input: {
  step: OnboardingStepId;
  isLast: boolean;
  projectSuggestions: ProjectSuggestionsController;
  orchestration: OrchestrationSetupController;
  plugins: PluginsSetupController;
  deviceName: DeviceNameSetupController;
  onSaveDeviceName: () => void;
  onAdvance: () => void;
  onAddSuggestions: () => void;
  onApplyOrchestration: () => void;
  onApplyPlugins: () => void;
}): { label: string; busy: boolean; disabled?: boolean; onPress: () => void } {
  const { t } = useTranslation();
  const {
    step,
    isLast,
    projectSuggestions,
    orchestration,
    plugins,
    deviceName,
    onSaveDeviceName,
    onAdvance,
    onAddSuggestions,
    onApplyOrchestration,
    onApplyPlugins,
  } = input;
  const { checkedCount, isAdding } = projectSuggestions;
  const advanceLabel = isLast ? t("onboarding.setup.finish") : t("onboarding.setup.continue");
  // Rows leave the list as they are added, so the count can reach zero while adding.
  if (step === "projects" && (isAdding || checkedCount > 0)) {
    return {
      label: isAdding
        ? t("onboarding.setup.steps.projects.suggestions.adding")
        : t("onboarding.setup.steps.projects.suggestions.addSelected", { count: checkedCount }),
      busy: isAdding,
      onPress: onAddSuggestions,
    };
  }
  if (step === "device") {
    return {
      label: t("setupWalkthrough.deviceName.save"),
      busy: deviceName.isSaving,
      disabled: !deviceName.canSave,
      onPress: onSaveDeviceName,
    };
  }
  if (step === "orchestration") {
    return { label: advanceLabel, busy: orchestration.isApplying, onPress: onApplyOrchestration };
  }
  if (step === "plugins") {
    return { label: advanceLabel, busy: plugins.isApplying, onPress: onApplyPlugins };
  }
  return { label: advanceLabel, busy: false, onPress: onAdvance };
}

function useStepLabel(): (step: OnboardingStepId) => string {
  const { t } = useTranslation();
  return useCallback(
    (step) =>
      step === "device"
        ? t("setupWalkthrough.deviceName.label")
        : t(`onboarding.setup.steps.${step}.label`),
    [t],
  );
}

/** The step counter, which on desktop opens a menu that goes straight to any step. */
function StepMenu({
  state,
  counter,
  onSelect,
}: {
  state: OpenState;
  counter: string;
  onSelect: (step: OnboardingStepId) => void;
}) {
  const stepLabel = useStepLabel();
  const current = state.steps[state.stepIndex];
  const triggerStyle = useCallback(
    ({ hovered, open }: PressableStateCallbackType & { hovered?: boolean; open: boolean }) => [
      styles.menuTrigger,
      (hovered || open) && styles.menuTriggerActive,
    ],
    [],
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        style={triggerStyle}
        accessibilityRole="button"
        accessibilityLabel={`${stepLabel(current)}, ${counter}`}
        testID="onboarding-step-menu"
      >
        <Text style={styles.counter}>{counter}</Text>
        <ThemedChevronDown size={14} uniProps={mutedMapping} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="end" width={220}>
        {state.steps.map((step) => (
          <StepMenuItem
            key={step}
            step={step}
            label={stepLabel(step)}
            current={step === current}
            onSelect={onSelect}
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StepMenuItem({
  step,
  label,
  current,
  onSelect,
}: {
  step: OnboardingStepId;
  label: string;
  current: boolean;
  onSelect: (step: OnboardingStepId) => void;
}) {
  const handleSelect = useCallback(() => onSelect(step), [onSelect, step]);
  return (
    <DropdownMenuItem
      showSelectedCheck
      selected={current}
      onSelect={handleSelect}
      testID={`onboarding-step-${step}`}
    >
      {label}
    </DropdownMenuItem>
  );
}

const COLUMN_MAX_WIDTH = 510;

const styles = StyleSheet.create((theme) => ({
  content: {
    padding: 0,
    gap: 0,
  },
  body: {
    flex: 1,
    minHeight: 0,
  },
  gutter: {
    paddingHorizontal: theme.spacing[8],
  },
  gutterCompact: {
    paddingHorizontal: theme.spacing[6],
  },
  column: {
    width: "100%",
    maxWidth: COLUMN_MAX_WIDTH,
    alignSelf: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingTop: theme.spacing[6],
    paddingBottom: theme.spacing[3],
  },
  headerCompact: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingTop: theme.spacing[1],
    paddingBottom: theme.spacing[2],
  },
  heading: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  counter: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  menuTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
  },
  menuTriggerActive: {
    backgroundColor: theme.colors.interactionHighlight,
  },
  progressTrack: {
    height: theme.spacing[1] / 2,
    borderRadius: theme.borderRadius.full,
    overflow: "hidden",
    backgroundColor: theme.colors.border,
  },
  progressFill: {
    height: "100%",
    backgroundColor: theme.colors.accent,
  },
  scroll: {
    flex: 1,
    minHeight: 0,
  },
  stepBody: {
    width: "100%",
    maxWidth: COLUMN_MAX_WIDTH,
    alignSelf: "center",
    paddingVertical: theme.spacing[8],
    gap: theme.spacing[6],
  },
  stepHeader: {
    gap: theme.spacing[2],
  },
  stepTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize["4xl"],
    fontWeight: theme.fontWeight.medium,
  },
  stepDescription: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.5,
  },
  // The column already has its side padding; long labels wrap rather than clip on a phone.
  footer: {
    flexWrap: "wrap",
    paddingHorizontal: 0,
    paddingVertical: theme.spacing[4],
    borderTopColor: theme.colors.border,
  },
  footerActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
    marginLeft: "auto",
  },
}));
