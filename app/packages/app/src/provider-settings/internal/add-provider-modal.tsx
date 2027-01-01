// Added by Amble Contributors. Adapted from Paseo's add-provider-sheet. See app/MODIFICATIONS.md.
import Blocks from "lucide-react-native/icons/blocks";
import Copy from "lucide-react-native/icons/copy";
import HardDrive from "lucide-react-native/icons/hard-drive";
import SquareTerminal from "lucide-react-native/icons/square-terminal";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { SettingsCard, SettingsDetailRow } from "@/components/settings";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useHostFeature } from "@/runtime/host-features";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { useCustomCommandForm } from "./custom-command-step";
import { useDuplicateForm } from "./instance-sheet";
import type { ProviderSheetFrame } from "./sheet-frame";

export interface AddProviderModalProps {
  serverId: string;
  onClose: () => void;
  /** A provider was made here and is listed; open its detail. */
  onAdded: (providerId: string) => void;
  /** Opens the computer's local models, which own finding and setting them up. */
  onLocalModels: () => void;
  /** The registry step: the catalog of agents not added yet. */
  registry: ReactNode;
  /** The Remote agents tab. Null when this computer or this user cannot manage them. */
  remoteAgents: ReactNode | null;
  /** The size and back arrow of a surface the modal covers, such as setup. */
  frame?: ProviderSheetFrame;
}

type Tab = "providers" | "agents";
type Step = "registry" | "duplicate" | "custom";

const SNAP_POINTS = ["65%", "92%"];
const LIST_WIDTH = 560;
const CATALOG_WIDTH = 700;

const STEP_TITLES: Record<Step, string> = {
  registry: "settings.providers.addKind.registry",
  duplicate: "settings.providers.addKind.duplicate",
  custom: "settings.providers.addKind.customCommand",
};

const iconColor = (theme: Theme) => ({ color: theme.colors.foreground });
const ThemedBlocks = withUnistyles(Blocks);
const ThemedCopy = withUnistyles(Copy);
const ThemedHardDrive = withUnistyles(HardDrive);
const ThemedSquareTerminal = withUnistyles(SquareTerminal);
const registryIcon = <ThemedBlocks size={ICON_SIZE.md} uniProps={iconColor} />;
const duplicateIcon = <ThemedCopy size={ICON_SIZE.md} uniProps={iconColor} />;
const localIcon = <ThemedHardDrive size={ICON_SIZE.md} uniProps={iconColor} />;
const customIcon = <ThemedSquareTerminal size={ICON_SIZE.md} uniProps={iconColor} />;

/** A step is titled by its row and goes back to the list; the list is titled Add provider. */
function useModalHeader({
  step,
  returns,
  onBack,
  onClose,
}: {
  step: Step | null;
  returns: boolean | undefined;
  onBack: () => void;
  onClose: () => void;
}): SheetHeader {
  const { t } = useTranslation();
  return useMemo(() => {
    if (step) return { title: t(STEP_TITLES[step]), back: { onPress: onBack } };
    return {
      title: t("settings.providers.addProvider"),
      back: returns
        ? {
            onPress: onClose,
            accessibilityLabel: t("settings.providers.detail.backToProviders"),
          }
        : undefined,
    };
  }, [onBack, onClose, returns, step, t]);
}

/** Add provider: the kinds of provider one can add, and the remote agents a Bot can use. */
export function AddProviderModal({
  serverId,
  onClose,
  onAdded,
  onLocalModels,
  registry,
  remoteAgents,
  frame,
}: AddProviderModalProps) {
  const instances = useHostFeature(serverId, "providerInstances");
  const [step, setStep] = useState<Step | null>(null);
  // A creation that finishes after the user left its step adds the provider and opens nothing.
  const stepRef = useRef<Step | null>(null);
  useEffect(() => () => void (stepRef.current = null), []);
  const show = useCallback((next: Step | null) => {
    stepRef.current = next;
    setStep(next);
  }, []);

  const duplicated = useCallback(
    (providerId: string) => {
      if (stepRef.current === "duplicate") onAdded(providerId);
    },
    [onAdded],
  );
  const commanded = useCallback(
    (providerId: string) => {
      if (stepRef.current === "custom") onAdded(providerId);
    },
    [onAdded],
  );
  const duplicate = useDuplicateForm({ serverId, onCancel: onClose, onCreated: duplicated });
  const custom = useCustomCommandForm({ serverId, onCancel: onClose, onCreated: commanded });
  const resetDuplicate = duplicate.reset;
  const resetCustom = custom.reset;

  const leaveStep = useCallback(() => {
    resetDuplicate();
    resetCustom();
    show(null);
  }, [resetCustom, resetDuplicate, show]);
  const openRegistry = useCallback(() => show("registry"), [show]);
  const openDuplicate = useCallback(() => show("duplicate"), [show]);
  const openCustom = useCallback(() => show("custom"), [show]);
  const returns = frame?.returns;
  const header = useModalHeader({ step, returns, onBack: leaveStep, onClose });

  let footer: ReactNode;
  if (step === "duplicate") footer = duplicate.footer;
  if (step === "custom") footer = custom.footer;

  return (
    <AdaptiveModalSheet
      webOverlay
      visible
      onClose={onClose}
      header={header}
      footer={footer}
      showCloseButton={step !== null || !returns}
      desktopMaxWidth={frame?.desktopMaxWidth ?? (step === "registry" ? CATALOG_WIDTH : LIST_WIDTH)}
      desktopHeight={frame?.desktopHeight}
      snapPoints={frame?.snapPoints ?? SNAP_POINTS}
      testID="host-page-add-provider-card"
    >
      <FirstStep
        shown={step === null}
        remoteAgents={remoteAgents}
        duplicate={instances}
        onRegistry={openRegistry}
        onDuplicate={openDuplicate}
        onLocalModels={onLocalModels}
        onCustom={openCustom}
      />
      {step === "registry" ? registry : null}
      {step === "duplicate" ? duplicate.body : null}
      {step === "custom" ? custom.body : null}
    </AdaptiveModalSheet>
  );
}

/**
 * The Providers and Remote agents tabs. Stays mounted behind a later step, and keeps the Remote
 * agents tab once visited, so neither the chosen tab nor a half-filled agent is lost.
 */
function FirstStep({
  shown,
  remoteAgents,
  ...kinds
}: {
  shown: boolean;
  remoteAgents: ReactNode | null;
} & ProviderKindsProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("providers");
  const [agentsVisited, setAgentsVisited] = useState(false);
  const changeTab = useCallback((next: Tab) => {
    setTab(next);
    if (next === "agents") setAgentsVisited(true);
  }, []);
  const tabs = useMemo(
    () => [
      {
        value: "providers" as const,
        label: t("settings.providers.addKind.providersTab"),
        testID: "add-provider-tab-providers",
      },
      {
        value: "agents" as const,
        label: t("agUiSettings.title"),
        testID: "add-provider-tab-agents",
      },
    ],
    [t],
  );
  const providers = tab === "providers" || !remoteAgents;
  return (
    <View style={shown ? styles.firstStep : styles.hidden}>
      {remoteAgents ? (
        <SegmentedControl
          fill
          options={tabs}
          value={tab}
          onValueChange={changeTab}
          testID="add-provider-tabs"
        />
      ) : null}
      {providers ? <ProviderKinds {...kinds} /> : null}
      {remoteAgents && agentsVisited ? (
        <View style={providers ? styles.hidden : undefined}>{remoteAgents}</View>
      ) : null}
    </View>
  );
}

interface ProviderKindsProps {
  /** The computer can make a copy of a provider. */
  duplicate: boolean;
  onRegistry: () => void;
  onDuplicate: () => void;
  onLocalModels: () => void;
  onCustom: () => void;
}

/** One row for each kind of provider. */
function ProviderKinds({
  duplicate,
  onRegistry,
  onDuplicate,
  onLocalModels,
  onCustom,
}: ProviderKindsProps) {
  const { t } = useTranslation();
  return (
    <SettingsCard testID="add-provider-kinds">
      <SettingsDetailRow
        label={t("settings.providers.addKind.registry")}
        hint={t("settings.providers.addKind.registryHint")}
        leading={registryIcon}
        onPress={onRegistry}
        testID="add-provider-kind-registry"
      />
      {duplicate ? (
        <SettingsDetailRow
          label={t("settings.providers.addKind.duplicate")}
          hint={t("settings.providers.addKind.duplicateHint")}
          leading={duplicateIcon}
          onPress={onDuplicate}
          testID="add-provider-kind-duplicate"
        />
      ) : null}
      <SettingsDetailRow
        label={t("settings.providers.addKind.localModels")}
        hint="Ollama, LM Studio, llama.cpp"
        leading={localIcon}
        onPress={onLocalModels}
        testID="add-provider-kind-local"
      />
      <SettingsDetailRow
        label={t("settings.providers.addKind.customCommand")}
        hint={t("settings.providers.addKind.customCommandHint")}
        leading={customIcon}
        onPress={onCustom}
        testID="add-provider-kind-custom"
      />
    </SettingsCard>
  );
}

const styles = StyleSheet.create((theme) => ({
  // The sheet's own gap between sections.
  firstStep: { gap: theme.spacing[4] },
  hidden: { display: "none" },
}));
