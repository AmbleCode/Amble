import {
  lazy,
  Suspense,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from "react";
import { Platform, Text, View, useWindowDimensions } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import ClipboardCheck from "lucide-react-native/icons/clipboard-check";
import Image from "lucide-react-native/icons/image";
import Send from "lucide-react-native/icons/send";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import Tag from "lucide-react-native/icons/tag";
import Upload from "lucide-react-native/icons/upload";
import type {
  PublishOwnerScripts,
  DesktopBuildTarget,
  DesktopBuildTargetStatus,
  DesktopReleaseDestination,
  DesktopReleaseInspectResponse,
  DesktopSigningMode,
  FastlaneActionId,
  FastlaneActionParameters,
  PublishScript,
  ScreenshotScaffoldId,
  StoreActionCatalogEntry,
  StorePlatform,
} from "@getpaseo/protocol/store-submission";
import { useTranslation } from "react-i18next";
import { storePublishToolsToolkitResources } from "@/i18n/resources/store-publish-tools-toolkit";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { bySizing } from "@/components/ui/control-sizing";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useReducedMotion } from "react-native-reanimated";
import { ScrollView } from "@/components/ui/scroll-view";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { StatusBadge } from "@/components/ui/status-badge";
import { FormTextInput } from "@/components/ui/form-field";
import { settingsStyles } from "@/styles/settings";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { OwnerScriptsPanel, useOwnerScriptsText } from "./owner-scripts-panel";
import { publishFailureMessage } from "./publish-errors";
import { useReleaseToolsModel } from "./use-release-tools-model";
import {
  EMPTY_TOOL_DRAFT,
  englishToolkitText,
  localizeToolMessage,
  toolParameters,
  type ReleaseToolsModel,
  type ToolkitText,
  type ToolResult,
  type ToolScaffold,
} from "./release-tools-model";
import { ScreenshotGuide } from "./screenshot-guide";
import { radioKeyHandler, radioTabIndex } from "./radio-keyboard";
import { scriptRunRecovery, useScriptRunRecovery } from "./script-run-recovery";
import type { PublishTarget } from "./publish-model";

/**
 * Translates `storePublishTools.toolkit.<path>`. Falls back to the bundled English when the
 * namespace is not registered (isolated component tests), so no key ever reaches a screen.
 */
function useToolkitText(): ToolkitText {
  const { t, i18n } = useTranslation();
  return useCallback<ToolkitText>(
    (path, params) => {
      const key = `storePublishTools.toolkit.${path}`;
      if (typeof i18n?.exists === "function" && i18n.exists(key)) return t(key, params);
      return englishToolkitText(path, params);
    },
    [t, i18n],
  );
}

const ThemedChevronRight = withUnistyles(ChevronRight);
const ThemedCheck = withUnistyles(Check);
const ThemedUpload = withUnistyles(Upload);
const ThemedSend = withUnistyles(Send);
const ThemedClipboardCheck = withUnistyles(ClipboardCheck);
const ThemedShieldCheck = withUnistyles(ShieldCheck);
const ThemedImage = withUnistyles(Image);
const ThemedTag = withUnistyles(Tag);
const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const foregroundColorMapping = (theme: Theme) => ({ color: theme.colors.foreground });
const onAccentColorMapping = (theme: Theme) => ({ color: theme.colors.accentForeground });
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);

/** A checklist mark: the step's number until it has run, then a tick. */
function StepMark({ step, completed }: { step: number; completed: boolean }): ReactElement {
  return (
    <View style={styles.stepMark}>
      {completed ? (
        <ThemedCheck size={ICON_SIZE.sm} uniProps={foregroundColorMapping} />
      ) : (
        <Text style={styles.stepMarkText}>{step}</Text>
      )}
    </View>
  );
}

/** How many of this group's steps have run, so the page reads as a checklist. */
function GroupProgress({
  completed,
  total,
}: {
  completed: number;
  total: number;
}): ReactElement | null {
  if (total === 0) return null;
  return (
    <View
      style={styles.progress}
      testID="store-publish-tools-progress"
      accessibilityLabel={`${completed} / ${total}`}
    >
      <ThemedCheck size={ICON_SIZE.xs} uniProps={mutedColorMapping} />
      <Text style={styles.progressText}>
        {completed}
        {" / "}
        {total}
      </Text>
    </View>
  );
}

const TARGET_VALUES: readonly PublishTarget[] = ["mobile", "desktop", "web", "custom", "local"];

type TrackName = NonNullable<FastlaneActionParameters["track"]>;
type ReleaseStatusName = NonNullable<FastlaneActionParameters["releaseStatus"]>;

const TRACK_VALUES: readonly TrackName[] = ["internal", "alpha", "beta", "production"];

const RELEASE_STATUS_VALUES: readonly ReleaseStatusName[] = [
  "draft",
  "completed",
  "halted",
  "inProgress",
];

type ActionGroup =
  | "Upload"
  | "TestFlight"
  | "Quality checks"
  | "Code signing"
  | "Screenshots"
  | "Versioning";

/** The curated actions, mirrored from the host registry so the UI can group and explain them. */
interface PublishAction {
  id: FastlaneActionId;
  platform: StorePlatform | "any";
  group: ActionGroup;
  label: string;
  hint: string;
  /** Every parameter the host declares for the action. */
  parameters: readonly ParameterName[];
  /** Parameters the host marks required, so Run can refuse what this version cannot collect. */
  requiredParameters: readonly ParameterName[];
  /** Host base risk. `android.supply` is effectively irreversible for production + completed. */
  risk?: StoreActionCatalogEntry["risk"];
  /**
   * What the host says this project still needs. Absent is unknown, not ready: an older
   * host sends no readiness, so the sheet stays quiet rather than claiming a green light.
   */
  unmet?: string;
}

type ActionRisk = NonNullable<StoreActionCatalogEntry["risk"]>;
type ParameterName = keyof FastlaneActionParameters;

interface ParameterSpec {
  kind: "boolean" | "text" | "list";
  /** Label and hint text live under `parameters.<name>` in the toolkit resources. */
  hasHint: boolean;
}

/** How the Options disclosure renders each optional parameter. */
const PARAMETER_SPECS: Partial<Record<ParameterName, ParameterSpec>> = {
  submitForReview: { kind: "boolean", hasHint: true },
  automaticRelease: { kind: "boolean", hasHint: true },
  phasedRelease: { kind: "boolean", hasHint: true },
  uploadMetadata: { kind: "boolean", hasHint: false },
  uploadScreenshots: { kind: "boolean", hasHint: false },
  changelog: { kind: "text", hasHint: false },
  locales: { kind: "list", hasHint: true },
  devices: { kind: "list", hasHint: true },
  testers: { kind: "list", hasHint: true },
  groups: { kind: "list", hasHint: true },
};

function showsTrack(action: PublishAction): boolean {
  return action.parameters.includes("track");
}

function showsReleaseStatus(action: PublishAction): boolean {
  return action.parameters.includes("releaseStatus");
}

function optionalParameters(action: PublishAction): ParameterName[] {
  return action.parameters.filter(
    (name) => name !== "track" && name !== "releaseStatus" && PARAMETER_SPECS[name] !== undefined,
  );
}

function optionTextValue(spec: ParameterSpec, value: unknown): string {
  if (spec.kind === "list" && Array.isArray(value)) return value.join(", ");
  if (typeof value === "string") return value;
  return "";
}

/** Risk is parameter-dependent for `android.supply`; mirror the host's rule at Run time. */
function effectiveRisk(
  action: PublishAction,
  track: TrackName,
  releaseStatus: ReleaseStatusName,
  options: Record<string, unknown> = {},
): ActionRisk {
  if (action.id === "android.supply") {
    return track === "production" && releaseStatus !== "draft" ? "irreversible" : "reversible";
  }
  if (action.id === "ios.pilot")
    return Array.isArray(options.groups) && options.groups.length ? "irreversible" : "reversible";
  if (action.id === "ios.deliver" && options.submitForReview) return "irreversible";
  return action.risk ?? "reversible";
}

function collectableParameters(action: PublishAction): boolean {
  return action.requiredParameters.every((name) => name === "track" || name === "releaseStatus");
}

const GROUP_ORDER: readonly ActionGroup[] = [
  "Upload",
  "TestFlight",
  "Quality checks",
  "Code signing",
  "Screenshots",
  "Versioning",
];

/** Resource key (under `groups`) for each group; the English name stays the stable id. */
const GROUP_KEYS: Record<ActionGroup, string> = {
  Upload: "upload",
  TestFlight: "testFlight",
  "Quality checks": "qualityChecks",
  "Code signing": "codeSigning",
  Screenshots: "screenshots",
  Versioning: "versioning",
};

function groupSlug(group: ActionGroup): string {
  return group.toLowerCase().replace(/\s+/g, "-");
}

function groupIcon(group: ActionGroup, active: boolean): ReactElement {
  const uniProps = active ? foregroundColorMapping : mutedColorMapping;
  switch (group) {
    case "Upload":
      return <ThemedUpload size={ICON_SIZE.md} uniProps={uniProps} />;
    case "TestFlight":
      return <ThemedSend size={ICON_SIZE.md} uniProps={uniProps} />;
    case "Quality checks":
      return <ThemedClipboardCheck size={ICON_SIZE.md} uniProps={uniProps} />;
    case "Code signing":
      return <ThemedShieldCheck size={ICON_SIZE.md} uniProps={uniProps} />;
    case "Screenshots":
      return <ThemedImage size={ICON_SIZE.md} uniProps={uniProps} />;
    case "Versioning":
      return <ThemedTag size={ICON_SIZE.md} uniProps={uniProps} />;
  }
}

const ACTIONS: readonly PublishAction[] = [
  {
    id: "android.supply",
    platform: "android",
    group: "Upload",
    label: "Upload to Google Play",
    hint: "Uploads the build to a Play track with the chosen release status.",
    parameters: ["track", "releaseStatus", "changelog"],
    requiredParameters: ["track", "releaseStatus"],
  },
  {
    id: "ios.deliver",
    platform: "ios",
    group: "Upload",
    label: "Upload to App Store Connect",
    hint: "Uploads the .ipa with metadata and screenshots, optionally submitting for review.",
    parameters: [
      "submitForReview",
      "automaticRelease",
      "phasedRelease",
      "uploadMetadata",
      "uploadScreenshots",
      "changelog",
      "locales",
    ],
    requiredParameters: [],
  },
  {
    id: "ios.pilot",
    platform: "ios",
    group: "TestFlight",
    label: "Distribute to TestFlight",
    hint: "Uploads the build to TestFlight. Groups distribute to external testers and may submit Beta App Review.",
    parameters: ["changelog", "groups"],
    requiredParameters: [],
  },
  {
    id: "ios.latest_testflight_build_number",
    platform: "ios",
    group: "Versioning",
    label: "Read the latest TestFlight build",
    hint: "Reads the most recent TestFlight build number for the app.",
    parameters: [],
    requiredParameters: [],
  },
  {
    id: "ios.precheck",
    platform: "ios",
    group: "Quality checks",
    label: "Run precheck",
    hint: "Checks App Store metadata before submission.",
    parameters: [],
    requiredParameters: [],
  },
  {
    id: "android.validate_credentials",
    platform: "android",
    group: "Quality checks",
    label: "Validate Play credentials",
    hint: "Checks the Play service-account JSON before an upload.",
    parameters: [],
    requiredParameters: [],
  },
  {
    id: "ios.match",
    platform: "ios",
    group: "Code signing",
    label: "Sync code signing",
    hint: "Syncs certificates and provisioning profiles from your signing repository.",
    parameters: [],
    requiredParameters: [],
  },
  {
    id: "ios.sigh",
    platform: "ios",
    group: "Code signing",
    label: "Get provisioning profile",
    hint: "Creates or downloads the app's provisioning profile.",
    parameters: [],
    requiredParameters: [],
  },
  {
    id: "ios.cert",
    platform: "ios",
    group: "Code signing",
    label: "Get signing certificate",
    hint: "Creates or downloads the app's signing certificate.",
    parameters: [],
    requiredParameters: [],
  },
  {
    id: "ios.pem",
    platform: "ios",
    group: "Code signing",
    label: "Get push certificate",
    hint: "Creates or renews the push notification certificate.",
    parameters: [],
    requiredParameters: [],
  },
  {
    id: "ios.snapshot",
    platform: "ios",
    group: "Screenshots",
    label: "Capture iOS screenshots",
    hint: "Runs the project's UI tests and captures localized screenshots.",
    parameters: ["locales", "devices"],
    requiredParameters: [],
  },
  {
    id: "android.screengrab",
    platform: "android",
    group: "Screenshots",
    label: "Capture Android screenshots",
    hint: "Runs the project's instrumentation tests and captures screenshots.",
    parameters: ["locales"],
    requiredParameters: [],
  },
  {
    id: "screenshots.frame",
    platform: "any",
    group: "Screenshots",
    label: "Frame screenshots",
    hint: "Adds device frames around captured screenshots.",
    parameters: [],
    requiredParameters: [],
  },
  {
    id: "android.track_version_codes",
    platform: "android",
    group: "Versioning",
    label: "Read Play track version codes",
    hint: "Reads the version codes already used on a Play track.",
    parameters: ["track"],
    requiredParameters: [],
  },
];

function visibleActions(
  actions: readonly PublishAction[],
  platform: StorePlatform,
): readonly PublishAction[] {
  return actions.filter((action) => action.platform === "any" || action.platform === platform);
}

function platformForAction(id: FastlaneActionId): StorePlatform | "any" {
  if (id.startsWith("android.")) return "android";
  if (id.startsWith("ios.")) return "ios";
  return "any";
}

/** Turn the host's catalog into the shape this page renders; the bundled list is the fallback. */
function fromCatalog(entries: readonly StoreActionCatalogEntry[]): PublishAction[] {
  return entries.map((entry) => ({
    id: entry.id,
    platform: entry.platform ?? platformForAction(entry.id),
    group: entry.group,
    label: entry.label,
    hint: entry.summary,
    parameters: entry.parameters.filter((name) => name !== "testers"),
    requiredParameters: entry.requiredParameters,
    risk: entry.risk,
    ...(entry.unmet ? { unmet: entry.unmet } : {}),
  }));
}

/** The failure text is Amble-owned and fixed; the caller translates it when it renders. */
function errorMessage(_error: unknown): string {
  return englishToolkitText("common.requestFailed");
}

const REQUEST_FAILED_ENGLISH = englishToolkitText("common.requestFailed");
function localizeToolMessageOrRequest(text: string, tk: ToolkitText): string {
  return text === REQUEST_FAILED_ENGLISH ? tk("common.requestFailed") : text;
}

/** Missing requirements that Publish setup resolves. Matched on the host's fixed English. */
const SETUP_REQUIREMENTS = new Set(
  [
    "needPlayKey",
    "needAppStoreKey",
    "needIdentity",
    "needIdentityNextStep",
    "fastlaneMissing",
    "needAndroidBundle",
    "needIosArtifact",
  ].map((key) => `messages.${key}`),
);

function fixedInSetup(message: string): boolean {
  return SETUP_REQUIREMENTS.has(localizeToolMessage(message, (path) => path));
}

/** The one button that gets a blocked requirement moving: open Setup, or check again. */
function RequirementNotice({
  message,
  testID,
  disabled,
  onOpenSetup,
  onCheckAgain,
}: {
  message: string;
  testID: string;
  disabled: boolean;
  onOpenSetup: () => void;
  onCheckAgain: () => void;
}): ReactElement {
  const tk = useToolkitText();
  const setup = fixedInSetup(message);
  return (
    <View style={styles.requirement}>
      <View style={styles.requirementLead}>
        <StatusBadge variant="muted" label={tk("action.notReady")} />
        <Text style={styles.requirementText} testID={testID}>
          {localizeToolMessage(message, tk)}
        </Text>
      </View>
      <Button
        variant="outline"
        size="sm"
        disabled={!setup && disabled}
        onPress={setup ? onOpenSetup : onCheckAgain}
        style={styles.cardAction}
        testID={`${testID}-fix`}
      >
        {setup ? tk("action.openSetup") : tk("action.checkAgain")}
      </Button>
    </View>
  );
}

/** Resource key segment for an action id, since ids contain dots. */
function actionKey(id: FastlaneActionId): string {
  return id.replace(/[^a-zA-Z0-9]/g, "_");
}

type EnglishActionText = Record<string, { label: string; hint: string }>;
const ENGLISH_ACTIONS: EnglishActionText = storePublishToolsToolkitResources.en.toolkit.actions;

/**
 * Host catalog text is translated only when it matches the bundled English for that action id,
 * so a newer host's own wording is never replaced. Other text is shown as the host sent it.
 */
function actionText(tk: ToolkitText, action: PublishAction, field: "label" | "hint"): string {
  const key = actionKey(action.id);
  const english = ENGLISH_ACTIONS[key]?.[field];
  return english !== undefined && english === action[field]
    ? tk(`actions.${key}.${field}`)
    : action[field];
}

/** Guards late async responses from writing state after the sheet has closed. */
function useMountedRef(): { current: boolean } {
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  return mounted;
}

function irreversibleDescription(
  action: PublishAction,
  track: TrackName,
  releaseStatus: ReleaseStatusName,
  tk: ToolkitText,
): string {
  if (action.id === "android.supply") {
    return tk("irreversible.androidSupply", {
      track,
      status: tk(`statusWords.${releaseStatus}`),
    });
  }
  if (action.id === "ios.pilot") return tk("irreversible.iosPilot");
  return tk("irreversible.generic");
}

type DesktopState = DesktopReleaseInspectResponse["payload"];

const DESKTOP_TARGET_LABELS: Record<DesktopBuildTarget, string> = {
  win: "Windows",
  mac: "macOS",
  linux: "Linux",
};

/** Resource key (under `desktop.hosts`) for the computer doing the build, from its host platform. */
const DESKTOP_HOST_KEYS: Record<string, string> = {
  darwin: "mac",
  win32: "win",
  linux: "linux",
};

function desktopSigningOptions(tk: ToolkitText): SegmentedControlOption<DesktopSigningMode>[] {
  return [
    {
      value: "sign",
      label: tk("desktop.signingSign"),
      testID: "store-publish-desktop-signing-sign",
    },
    {
      value: "skip",
      label: tk("desktop.signingSkip"),
      testID: "store-publish-desktop-signing-skip",
    },
  ];
}

function desktopDestinationOptions(
  tk: ToolkitText,
): SegmentedControlOption<DesktopReleaseDestination>[] {
  return [
    {
      value: "upload",
      label: tk("desktop.destUpload"),
      testID: "store-publish-desktop-destination-upload",
    },
    {
      value: "local",
      label: tk("desktop.destLocal"),
      testID: "store-publish-desktop-destination-local",
    },
  ];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const PUBLISH_PROVIDER_LABELS: Record<string, string> = {
  github: "GitHub Releases",
  gitlab: "GitLab Releases",
  bitbucket: "Bitbucket",
  s3: "Amazon S3",
  spaces: "DigitalOcean Spaces",
  gcs: "Google Cloud Storage",
  keygen: "Keygen",
  snap: "Snap Store",
};

function publishProviderLabel(provider: string, tk: ToolkitText): string {
  if (provider === "generic") return tk("desktop.genericServer");
  return PUBLISH_PROVIDER_LABELS[provider] ?? provider;
}

/**
 * A readable config with no publish provider cannot serve an upload. An opaque config and an
 * older host that sends no `publish` are not judged here; the host refuses at run time.
 */
function canUploadToProvider(desktop: DesktopState | null): boolean {
  const publish = desktop?.publish;
  if (!publish || publish.opaque) return true;
  return publish.provider !== null;
}

interface DesktopOptionSummary {
  uploadAvailable: boolean;
  providerLabel: string | null;
  signingConfigured: boolean | null;
}

function summarizeDesktopOptions(
  desktop: DesktopState | null,
  tk: ToolkitText,
): DesktopOptionSummary {
  const provider = desktop?.publish?.provider ?? null;
  return {
    uploadAvailable: canUploadToProvider(desktop),
    providerLabel: provider ? publishProviderLabel(provider, tk) : null,
    signingConfigured: desktop?.signing?.configured ?? null,
  };
}

function desktopTargetForHost(host: string | undefined): DesktopBuildTarget | null {
  if (host === "darwin") return "mac";
  if (host === "win32") return "win";
  if (host === "linux") return "linux";
  return null;
}

function desktopAckLabel(input: {
  optionsSupported: boolean;
  localBuild: boolean;
  signing: DesktopSigningMode;
  signingConfigured: boolean | null;
  tk: ToolkitText;
}): string {
  const { optionsSupported, localBuild, signing, signingConfigured, tk } = input;
  if (!optionsSupported) return tk("desktop.ackUpload");
  const unsigned = signing === "skip";
  const noCredentials = signing === "sign" && signingConfigured === false;
  if (localBuild) {
    if (unsigned) return tk("desktop.ackLocalUnsigned");
    if (noCredentials) return tk("desktop.ackLocalNoCredentials");
    return tk("desktop.ackLocal");
  }
  if (unsigned) return tk("desktop.ackUploadUnsigned");
  if (noCredentials) return tk("desktop.ackUploadNoCredentials");
  return tk("desktop.ackUpload");
}

const DesktopTargetChip = memo(function DesktopTargetChip({
  target,
  selected,
  onToggle,
}: {
  target: DesktopBuildTargetStatus;
  selected: boolean;
  onToggle: (target: DesktopBuildTarget) => void;
}): ReactElement {
  const accessibilityState = useMemo(
    () => ({ checked: selected, disabled: !target.supported }),
    [selected, target.supported],
  );
  const handlePress = useCallback(() => onToggle(target.id), [onToggle, target.id]);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={accessibilityState}
      testID={`store-publish-desktop-target-${target.id}`}
      disabled={!target.supported}
      onPress={handlePress}
      style={[
        styles.chip,
        selected && styles.chipSelected,
        !target.supported && styles.chipDisabled,
      ]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
        {DESKTOP_TARGET_LABELS[target.id]}
      </Text>
    </Pressable>
  );
});

function DesktopBuildOptions({
  targets,
  selected,
  signing,
  destination,
  signingDetail,
  uploadAvailable,
  providerLabel,
  onToggleTarget,
  onSigningChange,
  onDestinationChange,
}: {
  targets: DesktopBuildTargetStatus[];
  selected: DesktopBuildTarget[];
  signing: DesktopSigningMode;
  destination: DesktopReleaseDestination;
  signingDetail: string | undefined;
  uploadAvailable: boolean;
  providerLabel: string | null;
  onToggleTarget: (target: DesktopBuildTarget) => void;
  onSigningChange: (mode: DesktopSigningMode) => void;
  onDestinationChange: (destination: DesktopReleaseDestination) => void;
}): ReactElement {
  const tk = useToolkitText();
  const signingOptions = useMemo(() => desktopSigningOptions(tk), [tk]);
  const destinationOptions = useMemo<SegmentedControlOption<DesktopReleaseDestination>[]>(() => {
    const options = desktopDestinationOptions(tk);
    return uploadAvailable
      ? options
      : [
          { ...options[0], disabled: true },
          ...options.filter((option) => option.value === "local"),
        ];
  }, [uploadAvailable, tk]);
  return (
    <>
      <View style={styles.group}>
        <Text style={styles.sectionLabel}>{tk("desktop.buildFor")}</Text>
        <View style={styles.chipRow}>
          {targets.map((target) => (
            <DesktopTargetChip
              key={target.id}
              target={target}
              selected={selected.includes(target.id)}
              onToggle={onToggleTarget}
            />
          ))}
        </View>
        {targets
          .filter((target) => !target.supported && target.detail)
          .map((target) => (
            <Text key={target.id} style={styles.cardHint}>
              {target.detail}
            </Text>
          ))}
      </View>
      <View style={styles.group}>
        <Text style={styles.sectionLabel}>{tk("desktop.signing")}</Text>
        <SegmentedControl<DesktopSigningMode>
          testID="store-publish-desktop-signing"
          size="sm"
          value={signing}
          onValueChange={onSigningChange}
          options={signingOptions}
        />
        {signingDetail ? <Text style={styles.cardHint}>{signingDetail}</Text> : null}
        {signing === "skip" ? (
          <>
            <StatusBadge variant="warning" label={tk("desktop.unsignedBadge")} />
            <Text style={styles.cardHint}>{tk("desktop.unsignedNote")}</Text>
          </>
        ) : null}
      </View>
      <View style={styles.group}>
        <Text style={styles.sectionLabel}>{tk("desktop.destination")}</Text>
        <SegmentedControl<DesktopReleaseDestination>
          testID="store-publish-desktop-destination"
          size="sm"
          value={destination}
          onValueChange={onDestinationChange}
          options={destinationOptions}
        />
        {providerLabel ? (
          <Text style={styles.cardHint}>
            {tk("desktop.uploadsTo", { provider: providerLabel })}
          </Text>
        ) : null}
        {!uploadAvailable ? (
          <Text style={styles.cardHint}>{tk("desktop.noPublishDestination")}</Text>
        ) : null}
      </View>
    </>
  );
}

function DesktopResultCard({
  message,
  artifacts,
  localBuild,
  outputDir,
  onReview,
}: {
  message: string;
  artifacts: { path: string; bytes: number }[];
  localBuild: boolean;
  outputDir: string | undefined;
  onReview: () => void;
}): ReactElement {
  const tk = useToolkitText();
  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <Text accessibilityRole="header" style={styles.heading}>
        {tk("desktop.completedTitle")}
      </Text>
      <Text style={styles.bodyText}>{message}</Text>
      {artifacts.length > 0 ? (
        <View style={styles.group}>
          <Text style={styles.sectionLabel}>{tk("desktop.installers")}</Text>
          {artifacts.map((artifact) => (
            <Text key={artifact.path} style={styles.mono}>
              {artifact.path} — {formatBytes(artifact.bytes)}
            </Text>
          ))}
        </View>
      ) : null}
      <Text style={styles.cardHint}>
        {localBuild
          ? tk("desktop.installersIn", { dir: outputDir ?? tk("desktop.outputFolder") })
          : tk("desktop.checkDestination")}
      </Text>
      <Button variant="secondary" onPress={onReview}>
        {tk("common.reviewAnotherRelease")}
      </Button>
    </View>
  );
}

const PublishTargetDropdown = lazy(() => import("./publish-target-dropdown"));
function PublishTargetFallback(): ReactElement {
  const tk = useToolkitText();
  return (
    <Button variant="outline" size="sm" disabled>
      {tk("common.loadingDestinations")}
    </Button>
  );
}
const PUBLISH_TARGET_FALLBACK = <PublishTargetFallback />;

/** The release mode, always the first decision in the sheet. */
export function StoreTargetControl({
  value,
  onChange,
  disabled = false,
  showWeb = false,
  showStore = true,
  showLocal = false,
}: {
  value: PublishTarget;
  onChange: (value: PublishTarget) => void;
  disabled?: boolean;
  showWeb?: boolean;
  showStore?: boolean;
  showLocal?: boolean;
}): ReactElement {
  const { width } = useWindowDimensions();
  const tk = useToolkitText();
  const options = TARGET_VALUES.map<SegmentedControlOption<PublishTarget>>((target) => ({
    value: target,
    label: tk(`targets.${target}`),
    testID: `store-publish-target-${target}`,
  })).filter(
    (option) =>
      (showLocal || option.value !== "local") &&
      (showWeb || option.value !== "web") &&
      (showStore || !["mobile", "desktop", "custom"].includes(option.value)),
  );
  if (showLocal && width < 500 && options.length > 3)
    return (
      <Suspense fallback={PUBLISH_TARGET_FALLBACK}>
        <PublishTargetDropdown
          value={value}
          options={options}
          disabled={disabled}
          onChange={onChange}
        />
      </Suspense>
    );
  return (
    <SegmentedControl<PublishTarget>
      testID="store-publish-target"
      style={styles.targetControl}
      size="sm"
      value={value}
      onValueChange={onChange}
      options={disabled ? options.map((option) => ({ ...option, disabled: true })) : options}
    />
  );
}

/** A trailing row that drills into the optional fastlane tools. */
export function ReleaseToolsRow({
  onPress,
  disabled = false,
}: {
  onPress: () => void;
  disabled?: boolean;
}): ReactElement {
  const tk = useToolkitText();
  return (
    <Pressable
      accessibilityRole="button"
      testID="store-publish-tools"
      disabled={disabled}
      onPress={onPress}
      style={styles.toolsRow}
    >
      <View style={styles.toolsText}>
        <Text style={styles.toolsTitle}>{tk("tools.title")}</Text>
        <Text style={styles.toolsHint}>{tk("tools.hint")}</Text>
      </View>
      <ThemedChevronRight size={ICON_SIZE.md} uniProps={mutedColorMapping} />
    </Pressable>
  );
}

function Acknowledgement({
  checked,
  label,
  onToggle,
  testID,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
  testID: string;
}): ReactElement {
  const accessibilityState = useMemo(() => ({ checked }), [checked]);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={accessibilityState}
      testID={testID}
      onPress={onToggle}
      style={styles.ack}
    >
      <View style={[styles.ackBox, checked && styles.ackBoxChecked]}>
        {checked ? (
          <ThemedCheck size={ICON_SIZE.xs} strokeWidth={3} uniProps={onAccentColorMapping} />
        ) : null}
      </View>
      <Text style={styles.ackText}>{label}</Text>
    </Pressable>
  );
}

function desktopEffectSummary(input: {
  desktop: DesktopState;
  targets: DesktopBuildTarget[];
  optionsSupported: boolean;
  destination: DesktopReleaseDestination;
  providerLabel: string | null;
  tk: ToolkitText;
}): { effectTitle: string; effectDetail: string } {
  const { desktop, targets, optionsSupported, destination, providerLabel, tk } = input;
  if (!optionsSupported) return { effectTitle: tk("desktop.effectBasic"), effectDetail: "" };
  const targetLabels = targets.map((target) => DESKTOP_TARGET_LABELS[target]);
  const hostLabel = tk(`desktop.hosts.${DESKTOP_HOST_KEYS[desktop.hostPlatform ?? ""] ?? "other"}`);
  return {
    effectTitle: tk("desktop.effectTitle", {
      targets:
        targetLabels.length > 0
          ? targetLabels.join(tk("common.listAnd"))
          : tk("desktop.desktopWord"),
      host: hostLabel,
    }),
    effectDetail:
      destination === "local"
        ? [
            tk("desktop.effectLocal"),
            ...(desktop.outputDir
              ? [tk("desktop.effectLocalDir", { dir: desktop.outputDir })]
              : []),
          ].join(" ")
        : tk("desktop.effectUpload", {
            destination: providerLabel ?? tk("desktop.projectDestination"),
          }),
  };
}

function DesktopReadyView({
  desktop,
  optionsSupported,
  targets,
  signing,
  destination,
  ack,
  busy,
  uncertain,
  showFailed,
  message,
  runLabel,
  ackLabel,
  uploadAvailable,
  providerLabel,
  hasClient,
  onToggleAck,
  onToggleTarget,
  onSigningChange,
  onDestinationChange,
  onRun,
  onRetry,
}: {
  desktop: DesktopState;
  optionsSupported: boolean;
  targets: DesktopBuildTarget[];
  signing: DesktopSigningMode;
  destination: DesktopReleaseDestination;
  ack: boolean;
  busy: boolean;
  uncertain: boolean;
  showFailed: boolean;
  message: string;
  runLabel: string;
  ackLabel: string;
  uploadAvailable: boolean;
  providerLabel: string | null;
  hasClient: boolean;
  onToggleAck: () => void;
  onToggleTarget: (target: DesktopBuildTarget) => void;
  onSigningChange: (mode: DesktopSigningMode) => void;
  onDestinationChange: (destination: DesktopReleaseDestination) => void;
  onRun: () => void;
  onRetry: () => void;
}): ReactElement {
  const tk = useToolkitText();
  const { effectTitle, effectDetail } = desktopEffectSummary({
    desktop,
    targets,
    optionsSupported,
    destination,
    providerLabel,
    tk,
  });
  return (
    <>
      <View style={styles.card} testID="store-publish-desktop">
        <View style={styles.cardHead}>
          <View style={styles.cardText}>
            <Text style={styles.cardTitle}>{tk("desktop.cardTitle")}</Text>
            <Text style={styles.cardHint}>
              {desktop.configPath
                ? tk("desktop.cardHintConfig", { path: desktop.configPath })
                : tk("desktop.cardHint")}
            </Text>
          </View>
          <StatusBadge variant="success" label={tk("common.ready")} />
        </View>
      </View>
      {optionsSupported ? (
        <DesktopBuildOptions
          targets={desktop.targets ?? []}
          selected={targets}
          signing={signing}
          destination={destination}
          signingDetail={desktop.signing?.detail}
          uploadAvailable={uploadAvailable}
          providerLabel={providerLabel}
          onToggleTarget={onToggleTarget}
          onSigningChange={onSigningChange}
          onDestinationChange={onDestinationChange}
        />
      ) : null}
      <View style={styles.card} testID="store-publish-desktop-effect">
        <Text style={styles.cardTitle}>{effectTitle}</Text>
        {effectDetail ? <Text style={styles.cardHint}>{effectDetail}</Text> : null}
        {optionsSupported && signing === "skip" ? (
          <Text style={styles.cardHint}>{tk("desktop.unsignedTesting")}</Text>
        ) : null}
      </View>
      <Acknowledgement
        checked={ack}
        label={ackLabel}
        onToggle={onToggleAck}
        testID="store-publish-desktop-ack"
      />
      <Button
        variant="default"
        onPress={onRun}
        disabled={
          !ack || busy || !hasClient || uncertain || (optionsSupported && targets.length === 0)
        }
        testID="store-publish-desktop-run"
      >
        {runLabel}
      </Button>
      {uncertain ? (
        <Button variant="secondary" onPress={onRetry} testID="store-publish-desktop-retry">
          {tk("common.recheck")}
        </Button>
      ) : null}
      {showFailed ? <Text style={styles.heading}>{tk("common.publishingFailed")}</Text> : null}
      {message ? (
        <Text style={styles.message} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
    </>
  );
}

/** Desktop release: inspect the project's packaging config, then build installers on confirm. */
export function DesktopReleasePanel({
  serverId,
  cwd,
  onBusyChange,
  optionsSupported = false,
}: {
  serverId: string;
  cwd: string;
  onBusyChange?: (busy: boolean) => void;
  optionsSupported?: boolean;
}): ReactElement {
  const tk = useToolkitText();
  const client = useHostRuntimeClient(serverId);
  const mounted = useMountedRef();
  const [desktop, setDesktop] = useState<DesktopState | null>(null);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [inspectAttempt, setInspectAttempt] = useState(0);
  const [resultStatus, setResultStatus] = useState<"success" | "failed" | null>(null);
  const [artifacts, setArtifacts] = useState<{ path: string; bytes: number }[]>([]);
  const runningRef = useRef(false);
  const [uncertain, setUncertain] = useState(false);
  const [targets, setTargets] = useState<DesktopBuildTarget[]>([]);
  const [signing, setSigning] = useState<DesktopSigningMode>("sign");
  const [destination, setDestination] = useState<DesktopReleaseDestination>("upload");
  const optionsSupportedRef = useRef(optionsSupported);
  optionsSupportedRef.current = optionsSupported;
  const defaultsAppliedRef = useRef<{
    desktop: DesktopState;
    optionsSupported: boolean;
  } | null>(null);

  const applyDefaultSelections = useCallback((result: DesktopState, withOptions: boolean) => {
    defaultsAppliedRef.current = { desktop: result, optionsSupported: withOptions };
    if (!withOptions || result.status !== "ready") return;
    const supported = (result.targets ?? [])
      .filter((target) => target.supported)
      .map((target) => target.id);
    const hostTarget = desktopTargetForHost(result.hostPlatform);
    setTargets(hostTarget && supported.includes(hostTarget) ? [hostTarget] : supported.slice(0, 1));
    setSigning("sign");
    setDestination(canUploadToProvider(result) ? "upload" : "local");
    setAck(false);
  }, []);

  useEffect(() => {
    let active = true;
    setDesktop(null);
    setError("");
    if (!client) return () => undefined;
    const load = async () => {
      try {
        const result = await client.inspectDesktopRelease({ cwd });
        if (active) {
          setDesktop(result);
          applyDefaultSelections(result, optionsSupportedRef.current);
        }
      } catch (cause) {
        if (active) setError(errorMessage(cause));
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [client, cwd, inspectAttempt, applyDefaultSelections]);

  useEffect(() => {
    if (!desktop) return;
    const applied = defaultsAppliedRef.current;
    if (applied && applied.desktop === desktop && applied.optionsSupported === optionsSupported) {
      return;
    }
    applyDefaultSelections(desktop, optionsSupported);
  }, [desktop, optionsSupported, applyDefaultSelections]);

  const toggleAck = useCallback(() => setAck((value) => !value), []);
  const toggleTarget = useCallback((target: DesktopBuildTarget) => {
    setAck(false);
    setTargets((current) =>
      current.includes(target) ? current.filter((item) => item !== target) : [...current, target],
    );
  }, []);
  const run = useCallback(async () => {
    if (!client || !ack || desktop?.status !== "ready" || runningRef.current || uncertain) return;
    if (optionsSupported && targets.length === 0) return;
    runningRef.current = true;
    setBusy(true);
    setResultStatus(null);
    onBusyChange?.(true);
    setMessage("");
    setArtifacts([]);
    try {
      const result = await client.runDesktopRelease({
        cwd,
        ...(optionsSupported ? { targets, signing, destination } : {}),
      });
      if (mounted.current) {
        setMessage(
          result.status === "completed" ? result.message : publishFailureMessage(result.message),
        );
        setResultStatus(result.status === "completed" ? "success" : "failed");
        setArtifacts(result.artifacts ?? []);
        setUncertain(false);
      }
    } catch {
      if (mounted.current) {
        setMessage(tk("desktop.resultUnknown"));
        setResultStatus(null);
        setUncertain(true);
      }
    } finally {
      runningRef.current = false;
      if (mounted.current) setBusy(false);
      onBusyChange?.(false);
    }
  }, [
    client,
    cwd,
    mounted,
    onBusyChange,
    uncertain,
    ack,
    desktop?.status,
    optionsSupported,
    targets,
    signing,
    destination,
    tk,
  ]);
  const clearUncertain = useCallback(() => {
    setUncertain(false);
    setAck(false);
    setMessage("");
    setArtifacts([]);
    setResultStatus(null);
    setInspectAttempt((value) => value + 1);
  }, []);
  const retryInspect = useCallback(() => {
    setError("");
    setInspectAttempt((value) => value + 1);
  }, []);
  const localBuild = optionsSupported && destination === "local";
  let runLabel = localBuild ? tk("desktop.buildInstallers") : tk("desktop.publishRelease");
  if (busy) {
    runLabel = localBuild ? tk("desktop.buildingInstallers") : tk("desktop.buildingUploading");
  } else if (uncertain) {
    runLabel = tk("common.checkBeforeRetry");
  }
  const { uploadAvailable, providerLabel, signingConfigured } = summarizeDesktopOptions(
    desktop,
    tk,
  );
  const ackLabel = desktopAckLabel({
    optionsSupported,
    localBuild,
    signing,
    signingConfigured,
    tk,
  });

  if (!client) {
    return (
      <Alert
        variant="warning"
        title={tk("common.connectTitle")}
        description={tk("common.connectBody")}
      />
    );
  }
  if (error) {
    return (
      <Alert
        variant="error"
        title={tk("desktop.inspectErrorTitle")}
        description={localizeToolMessageOrRequest(error, tk)}
      >
        <Button
          variant="secondary"
          onPress={retryInspect}
          testID="store-publish-desktop-inspect-retry"
        >
          {tk("common.tryAgain")}
        </Button>
      </Alert>
    );
  }

  if (!desktop) {
    return (
      <View style={styles.centered}>
        <ThemedLoadingSpinner size="small" uniProps={mutedColorMapping} />
        <Text style={styles.bodyText}>{tk("desktop.checking")}</Text>
      </View>
    );
  }

  if (desktop.scripts?.length) {
    return (
      <CustomScriptPanel
        serverId={serverId}
        cwd={cwd}
        onBusyChange={onBusyChange}
        source="desktop"
      />
    );
  }

  if (desktop.status === "manual") {
    return (
      <Alert
        variant="warning"
        title={tk("desktop.notConfigured")}
        description={
          <>
            {desktop.reason ? <Text style={styles.bodyText}>{desktop.reason}</Text> : null}
            {desktop.nextStep ? <Text style={styles.bodyStrong}>{desktop.nextStep}</Text> : null}
          </>
        }
      >
        <Button variant="secondary" onPress={retryInspect} testID="store-publish-desktop-recheck">
          {tk("common.checkAgain")}
        </Button>
      </Alert>
    );
  }

  if (resultStatus === "success") {
    return (
      <DesktopResultCard
        message={message}
        artifacts={artifacts}
        localBuild={localBuild}
        outputDir={desktop.outputDir}
        onReview={clearUncertain}
      />
    );
  }

  return (
    <DesktopReadyView
      desktop={desktop}
      optionsSupported={optionsSupported}
      targets={targets}
      signing={signing}
      destination={destination}
      ack={ack}
      busy={busy}
      uncertain={uncertain}
      showFailed={resultStatus === "failed"}
      message={message}
      runLabel={runLabel}
      ackLabel={ackLabel}
      uploadAvailable={uploadAvailable}
      providerLabel={providerLabel}
      hasClient={Boolean(client)}
      onToggleAck={toggleAck}
      onToggleTarget={toggleTarget}
      onSigningChange={setSigning}
      onDestinationChange={setDestination}
      onRun={run}
      onRetry={clearUncertain}
    />
  );
}

const ScriptOption = memo(function ScriptOption({
  script,
  selected,
  onSelect,
  disabled,
  onNavigate,
}: {
  script: PublishScript;
  selected: boolean;
  onSelect: (id: string) => void;
  disabled?: boolean;
  onNavigate: ReturnType<typeof radioKeyHandler>;
}): ReactElement {
  const handlePress = useCallback(() => onSelect(script.id), [onSelect, script.id]);
  const accessibilityState = useMemo(
    () => ({ checked: selected, disabled: Boolean(disabled) }),
    [selected, disabled],
  );
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={accessibilityState}
      aria-checked={selected}
      tabIndex={selected ? 0 : -1}
      {...(Platform.OS === "web" ? { onKeyDown: disabled ? undefined : onNavigate } : {})}
      testID={`store-publish-script-${script.id}`}
      onPress={handlePress}
      disabled={disabled}
      style={settingsStyles.row}
    >
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{script.label || script.id}</Text>
        <Text style={styles.mono}>{script.command}</Text>
      </View>
      <View style={[styles.radio, selected && styles.radioSelected]} />
    </Pressable>
  );
});

/** Test ids per source; the copy lives under `scripts.<source>` in the toolkit resources. */
const SCRIPT_GROUP_TEST_IDS = {
  custom: "store-publish-scripts",
  desktop: "store-publish-desktop-scripts",
};

function scriptRunLabel(
  label: string | undefined,
  pending: boolean,
  uncertain: boolean,
  tk: ToolkitText,
): string {
  if (pending) return tk("common.running");
  if (uncertain) return tk("common.checkBeforeRetry");
  return tk("scripts.runScript", { label: label ?? tk("scripts.scriptFallback") });
}

// COMPAT(storePublishOwnerScripts): added 2026-11-25, remove the gate after 2027-05-25.
function useOwnerScriptsSupported(serverId: string): boolean {
  return useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.storePublishOwnerScripts === true,
  );
}

const isRunnable = (script: PublishScript | null) => !!script && script.needsReview !== true;

function ScriptReviewNotice({ script }: { script: PublishScript | null }): ReactElement | null {
  const text = useOwnerScriptsText();
  return script?.needsReview ? (
    <Text style={styles.cardHint}>{text("needsReview", { label: script.label })}</Text>
  ) : null;
}

function DesktopScriptsHeading({ serverId }: { serverId: string }): ReactElement {
  const tk = useToolkitText();
  const text = useOwnerScriptsText();
  const owned = useOwnerScriptsSupported(serverId);
  return (
    <View>
      <Text style={styles.cardTitle}>{tk("scripts.desktopHeading")}</Text>
      <Text style={styles.cardHint}>{owned ? text("desktopHint") : tk("scripts.desktopHint")}</Text>
    </View>
  );
}

function EmptyScripts({
  source,
  onRecheck,
  children,
}: {
  source: "custom" | "desktop";
  onRecheck: () => void;
  children: ReactElement;
}): ReactElement {
  const tk = useToolkitText();
  return (
    <View style={styles.card} testID="store-publish-script-empty">
      <Text style={styles.cardTitle}>{tk(`scripts.${source}.empty`)}</Text>
      <Text style={styles.cardHint}>{tk(`scripts.${source}.setup`)}</Text>
      {children}
      <Button variant="secondary" onPress={onRecheck} testID="store-publish-script-recheck">
        {tk("common.checkAgain")}
      </Button>
    </View>
  );
}

/** Create and edit controls on a capable host; otherwise how to get them. */
function ScriptManagement({
  shown,
  serverId,
  owner,
  ...panel
}: {
  /** Only the Custom page manages scripts; Desktop runs them. */
  shown: boolean;
  serverId: string;
  cwd: string;
  owner: PublishOwnerScripts | null;
  scripts: PublishScript[];
  disabled: boolean;
  onChanged: () => void;
}): ReactElement | null {
  const text = useOwnerScriptsText();
  const supported = useOwnerScriptsSupported(serverId);
  if (!shown) return null;
  if (owner) return <OwnerScriptsPanel serverId={serverId} owner={owner} {...panel} />;
  return supported ? null : (
    <Text style={styles.cardHint} testID="store-publish-script-update-host">
      {text("updateHost")}
    </Text>
  );
}

/** Host refusals written by Amble itself, safe and useful to show as they are. */
const SCRIPT_REFUSALS = new Set(["STORE_SCRIPT_NOT_ADDED", "STORE_SCRIPT_SOURCE_CHANGED"]);

function scriptResultMessage(result: {
  status: string;
  message: string;
  diagnosticCode?: string;
}): string {
  if (result.status === "completed" || SCRIPT_REFUSALS.has(result.diagnosticCode ?? ""))
    return result.message;
  return publishFailureMessage(result.message);
}

/**
 * Custom script: pick a saved publish script, confirm, then run it. On hosts with
 * `storePublishOwnerScripts` the Custom page also manages them; older hosts list the
 * project's own declarations.
 */
export function CustomScriptPanel({
  serverId,
  cwd,
  onBusyChange,
  source = "custom",
}: {
  serverId: string;
  cwd: string;
  onBusyChange?: (busy: boolean) => void;
  source?: "custom" | "desktop";
}): ReactElement {
  const tk = useToolkitText();
  const { scope, run: sharedRun } = useScriptRunRecovery(serverId, cwd);
  const scriptGroup = useRef<View>(null);
  const client = useHostRuntimeClient(serverId);
  const mounted = useMountedRef();
  const [scripts, setScripts] = useState<PublishScript[] | null>(null);
  const [owner, setOwner] = useState<PublishOwnerScripts | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [inspectAttempt, setInspectAttempt] = useState(0);
  const [resultStatus, setResultStatus] = useState<"success" | "failed" | null>(null);
  const runningRef = useRef(false);
  const uncertain = sharedRun?.pending === false;
  const blocked = sharedRun !== null;

  useEffect(() => {
    let active = true;
    setScripts(null);
    setError("");
    if (!client) return () => undefined;
    const load = async () => {
      try {
        const result =
          source === "desktop"
            ? await client.inspectDesktopRelease({ cwd })
            : await client.listPublishScripts({ cwd });
        if (!active) return;
        const available = result.scripts ?? [];
        setOwner("owner" in result ? (result.owner ?? null) : null);
        setScripts(available);
        setAck(false);
        setSelectedId((chosen) =>
          available.some((script) => script.id === chosen) ? chosen : (available[0]?.id ?? null),
        );
      } catch (cause) {
        if (active) setError(errorMessage(cause));
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [client, cwd, inspectAttempt, source]);

  const selectScript = useCallback(
    (id: string) => {
      if (runningRef.current || blocked) return;
      setSelectedId(id);
      setAck(false);
      setMessage("");
      setResultStatus(null);
    },
    [blocked],
  );
  const toggleAck = useCallback(() => setAck((value) => !value), []);
  const resetReview = useCallback(() => {
    setAck(false);
    setMessage("");
    setResultStatus(null);
    setInspectAttempt((value) => value + 1);
  }, []);
  const reviewAnother = useCallback(() => {
    if (scriptRunRecovery.get(scope)) return;
    resetReview();
  }, [scope, resetReview]);
  const clearUncertain = useCallback(() => {
    if (scriptRunRecovery.acknowledge(scope)) resetReview();
  }, [scope, resetReview]);
  const retryInspect = useCallback(() => {
    setError("");
    setInspectAttempt((value) => value + 1);
  }, []);
  const run = useCallback(async () => {
    if (
      !client ||
      !ack ||
      !selectedId ||
      !scripts?.some((script) => script.id === selectedId) ||
      runningRef.current ||
      blocked
    )
      return;
    const token = scriptRunRecovery.start(scope, selectedId);
    if (!token) return;
    runningRef.current = true;
    setResultStatus(null);
    onBusyChange?.(true);
    setMessage("");
    try {
      const result = await client.runPublishScript({ cwd, scriptId: selectedId });
      scriptRunRecovery.finish(scope, token, false);
      if (mounted.current) {
        setMessage(scriptResultMessage(result));
        setResultStatus(result.status === "completed" ? "success" : "failed");
      }
    } catch {
      scriptRunRecovery.finish(scope, token, true);
      if (mounted.current) {
        setMessage("");
        setResultStatus(null);
      }
    } finally {
      runningRef.current = false;
      onBusyChange?.(false);
    }
  }, [client, cwd, selectedId, scripts, mounted, onBusyChange, blocked, ack, scope]);

  if (!client) {
    return (
      <Alert
        variant="warning"
        title={tk("common.connectTitle")}
        description={tk("common.connectBody")}
      />
    );
  }
  if (error) {
    return (
      <Alert
        variant="error"
        title={tk("scripts.inspectErrorTitle")}
        description={localizeToolMessageOrRequest(error, tk)}
      >
        <Button
          variant="secondary"
          onPress={retryInspect}
          testID="store-publish-script-inspect-retry"
        >
          {tk("common.tryAgain")}
        </Button>
      </Alert>
    );
  }

  if (!scripts) {
    return (
      <View style={styles.centered}>
        <ThemedLoadingSpinner size="small" uniProps={mutedColorMapping} />
        <Text style={styles.bodyText}>{tk("scripts.reading")}</Text>
      </View>
    );
  }

  const management = (
    <ScriptManagement
      shown={source === "custom"}
      serverId={serverId}
      cwd={cwd}
      owner={owner}
      scripts={scripts}
      disabled={blocked}
      onChanged={retryInspect}
    />
  );

  if (scripts.length === 0) {
    // A host with Owner scripts explains the empty list in its own management card.
    if (owner) return management;
    return (
      <EmptyScripts source={source} onRecheck={retryInspect}>
        {management}
      </EmptyScripts>
    );
  }

  const selected = scripts.find((script) => script.id === selectedId) ?? null;
  const groupTestId = SCRIPT_GROUP_TEST_IDS[source];
  const navigateScripts = radioKeyHandler({
    keys: scripts.map((script) => script.id),
    selectedKey: selectedId,
    onSelect: selectScript,
    focus: (id) => {
      const group = scriptGroup.current as unknown as HTMLElement | null;
      Array.from(group?.querySelectorAll?.<HTMLElement>('[role="radio"]') ?? [])
        .find((radio) => radio.dataset.testid === `store-publish-script-${id}`)
        ?.focus();
    },
  });
  if (resultStatus === "success" && !blocked) {
    return (
      <View style={styles.card} accessibilityLiveRegion="polite">
        <Text accessibilityRole="header" style={styles.heading}>
          {tk(`scripts.${source}.completed`)}
        </Text>
        <Text style={styles.bodyText}>{message}</Text>
        <Text style={styles.cardHint}>{tk(`scripts.${source}.result`)}</Text>
        <Button variant="secondary" onPress={reviewAnother}>
          {tk(`scripts.${source}.again`)}
        </Button>
      </View>
    );
  }
  const runLabel = scriptRunLabel(selected?.label, sharedRun?.pending === true, uncertain, tk);

  return (
    <>
      {source === "desktop" ? <DesktopScriptsHeading serverId={serverId} /> : null}
      <View
        style={styles.card}
        testID={groupTestId}
        ref={scriptGroup}
        accessibilityRole="radiogroup"
        accessibilityLabel={tk("scripts.commands")}
      >
        {scripts.map((script, index) => (
          <View key={script.id} style={index > 0 ? settingsStyles.rowBorder : undefined}>
            <ScriptOption
              script={script}
              selected={script.id === selectedId}
              onSelect={selectScript}
              disabled={blocked}
              onNavigate={navigateScripts}
            />
          </View>
        ))}
      </View>
      <Acknowledgement
        checked={ack}
        label={tk("scripts.ack")}
        onToggle={toggleAck}
        testID="store-publish-script-ack"
      />
      <Button
        variant="default"
        onPress={run}
        disabled={!ack || !isRunnable(selected) || blocked}
        testID="store-publish-script-run"
      >
        {runLabel}
      </Button>
      <ScriptReviewNotice script={selected} />
      {uncertain ? (
        <View>
          <Text style={styles.cardHint}>{tk("scripts.unknown")}</Text>
          <Button variant="secondary" onPress={clearUncertain} testID="store-publish-script-retry">
            {tk("common.recheck")}
          </Button>
        </View>
      ) : null}
      {resultStatus === "failed" ? (
        <Text style={styles.heading}>{tk(`scripts.${source}.failed`)}</Text>
      ) : null}
      {message && resultStatus !== "success" ? (
        <Text style={styles.message} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
      {management}
    </>
  );
}

const OptionField = memo(function OptionField({
  actionId,
  name,
  value,
  disabled,
  onChange,
}: {
  actionId: FastlaneActionId;
  name: ParameterName;
  value: unknown;
  disabled: boolean;
  onChange: (name: ParameterName, value: unknown) => void;
}): ReactElement | null {
  const tk = useToolkitText();
  const spec = PARAMETER_SPECS[name];
  const checked = value === true;
  const accessibilityState = useMemo(() => ({ checked }), [checked]);
  const testID = `store-publish-option-${actionId}-${name}`;
  const handleToggle = useCallback(() => {
    onChange(name, value === true ? undefined : true);
  }, [onChange, name, value]);
  const handleText = useCallback(
    (text: string) => {
      if (spec?.kind === "list") {
        const items = text
          .split(",")
          .map((item) => item.trim())
          .filter((item) => item.length > 0);
        onChange(name, items.length > 0 ? items : undefined);
        return;
      }
      onChange(name, text.trim().length > 0 ? text : undefined);
    },
    [onChange, name, spec?.kind],
  );

  if (!spec) return null;

  if (spec.kind === "boolean") {
    return (
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={accessibilityState}
        testID={testID}
        onPress={handleToggle}
        disabled={disabled}
        style={styles.optionRow}
      >
        <View style={[styles.ackBox, checked && styles.ackBoxChecked]}>
          {checked ? (
            <ThemedCheck size={ICON_SIZE.xs} strokeWidth={3} uniProps={onAccentColorMapping} />
          ) : null}
        </View>
        <View style={styles.optionText}>
          <Text style={styles.optionLabel}>{tk(`parameters.${name}.label`)}</Text>
          {spec.hasHint ? (
            <Text style={styles.optionHint}>{tk(`parameters.${name}.hint`)}</Text>
          ) : null}
        </View>
      </Pressable>
    );
  }

  const textValue = optionTextValue(spec, value);

  return (
    <View style={styles.optionField}>
      <Text style={styles.optionLabel}>{tk(`parameters.${name}.label`)}</Text>
      {spec.hasHint ? <Text style={styles.optionHint}>{tk(`parameters.${name}.hint`)}</Text> : null}
      <FormTextInput
        initialValue={textValue}
        onChangeText={handleText}
        multiline={spec.kind === "text"}
        editable={!disabled}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={tk(`parameters.${name}.label`)}
        testID={testID}
        style={spec.kind === "text" ? styles.optionTextArea : styles.optionInput}
      />
    </View>
  );
});

/**
 * The outcome of one run. A lost response is its own state: the command may have
 * reached the store, so the sheet never reports it as a failure the person can just retry.
 */
type ActionResult = ToolResult;

const RESULT_LABELS: Record<
  ActionResult["status"],
  { labelKey: string; variant: "success" | "error" | "warning" }
> = {
  completed: { labelKey: "results.finished", variant: "success" },
  failed: { labelKey: "results.failed", variant: "error" },
  unknown: { labelKey: "results.unknown", variant: "warning" },
};

function ActionOutcome({
  id,
  awaitingResponse,
  result,
  onRecheck,
  onOpenSetup,
}: {
  id: FastlaneActionId;
  awaitingResponse: boolean;
  result: ActionResult | undefined;
  onRecheck: () => void;
  onOpenSetup: () => void;
}): ReactElement | null {
  const tk = useToolkitText();
  if (!result) return null;
  const badge = RESULT_LABELS[result.status];
  const uncertain = result.status === "unknown";
  return (
    <View
      style={styles.result}
      accessibilityLiveRegion="polite"
      testID={`store-publish-result-${id}`}
    >
      <View style={styles.badgeRow}>
        <StatusBadge variant={badge.variant} label={tk(badge.labelKey)} />
      </View>
      <Text style={styles.resultMessage}>{localizeToolMessage(result.message, tk)}</Text>
      {result.value ? (
        <Text style={styles.resultValue} testID={`store-publish-result-${id}-value`}>
          {result.value}
        </Text>
      ) : null}
      {result.code ? (
        <Text style={styles.rowHint}>{tk("results.diagnostic", { code: result.code })}</Text>
      ) : null}
      {result.status === "failed" && fixedInSetup(result.message) ? (
        <Button
          variant="outline"
          size="sm"
          onPress={onOpenSetup}
          style={styles.cardAction}
          testID={`store-publish-result-${id}-setup`}
        >
          {tk("action.openSetup")}
        </Button>
      ) : null}
      {uncertain ? (
        <Button
          variant="secondary"
          size="sm"
          onPress={onRecheck}
          disabled={awaitingResponse}
          testID={`store-publish-result-${id}-recheck`}
          style={styles.cardAction}
        >
          {awaitingResponse ? tk("results.awaiting") : tk("common.recheck")}
        </Button>
      ) : null}
    </View>
  );
}

/** The irreversible-run question, shown in the row whose Run asked it. */
function ActionConfirmation({
  title,
  description,
  onCancel,
  onConfirm,
}: {
  title: string;
  description: string;
  onCancel: () => void;
  onConfirm: () => void;
}): ReactElement {
  const tk = useToolkitText();
  // Focusing Cancel brings the whole question into view in a scrolled sheet.
  useEffect(() => {
    (globalThis as { document?: Document }).document
      ?.querySelector<HTMLElement>('[data-testid="store-publish-action-cancel"]')
      ?.focus();
  }, []);
  return (
    <Alert
      variant="warning"
      title={title}
      description={description}
      testID="store-publish-action-warning"
    >
      <Button variant="outline" size="sm" onPress={onCancel} testID="store-publish-action-cancel">
        {tk("common.cancel")}
      </Button>
      <Button variant="default" size="sm" onPress={onConfirm} testID="store-publish-action-confirm">
        {tk("irreversible.confirmUpload")}
      </Button>
    </Alert>
  );
}

function RunButton({
  id,
  label,
  running,
  primary,
  uploads,
  disabled,
  onPress,
}: {
  id: FastlaneActionId;
  label: string;
  running: boolean;
  primary: boolean;
  uploads: boolean;
  disabled: boolean;
  onPress: () => void;
}): ReactElement {
  const tk = useToolkitText();
  return (
    <Button
      variant={primary ? "default" : "outline"}
      size="sm"
      loading={running}
      disabled={disabled}
      style={styles.toolAction}
      accessibilityLabel={running ? tk("action.runningLabel", { label }) : label}
      onPress={onPress}
      testID={`store-publish-action-${id}`}
    >
      {running ? tk("common.running") : tk(uploads ? "common.upload" : "common.run")}
    </Button>
  );
}

/** Track, release status and the optional parameters of an action that can run. */
function ActionSettings({
  action,
  track,
  releaseStatus,
  options,
  expanded,
  disabled,
  error,
  onTrackChange,
  onReleaseStatusChange,
  onToggleOptions,
  onOptionChange,
}: {
  action: PublishAction;
  track: TrackName;
  releaseStatus: ReleaseStatusName;
  options: Record<string, unknown>;
  expanded: boolean;
  disabled: boolean;
  /** Why these values cannot be sent, said next to them. */
  error: string | null;
  onTrackChange: (id: FastlaneActionId, value: TrackName) => void;
  onReleaseStatusChange: (id: FastlaneActionId, value: ReleaseStatusName) => void;
  onToggleOptions: (id: FastlaneActionId) => void;
  onOptionChange: (id: FastlaneActionId, name: ParameterName, value: unknown) => void;
}): ReactElement {
  const tk = useToolkitText();
  const trackOptions = useMemo<SegmentedControlOption<TrackName>[]>(
    () => TRACK_VALUES.map((value) => ({ value, label: tk(`tracks.${value}`) })),
    [tk],
  );
  const releaseStatusOptions = useMemo<SegmentedControlOption<ReleaseStatusName>[]>(
    () => RELEASE_STATUS_VALUES.map((value) => ({ value, label: tk(`releaseStatuses.${value}`) })),
    [tk],
  );
  const optionNames = optionalParameters(action);
  const optionCount = Object.keys(options).length;
  let optionsToggleLabel = tk("action.options");
  if (expanded) optionsToggleLabel = tk("action.hideOptions");
  else if (optionCount) optionsToggleLabel = tk("action.optionsSet", { count: optionCount });
  const handleTrack = useCallback(
    (value: TrackName) => onTrackChange(action.id, value),
    [action.id, onTrackChange],
  );
  const handleReleaseStatus = useCallback(
    (value: ReleaseStatusName) => onReleaseStatusChange(action.id, value),
    [action.id, onReleaseStatusChange],
  );
  const handleToggleOptions = useCallback(
    () => onToggleOptions(action.id),
    [onToggleOptions, action.id],
  );
  const handleOptionChange = useCallback(
    (name: ParameterName, value: unknown) => onOptionChange(action.id, name, value),
    [onOptionChange, action.id],
  );
  return (
    <>
      {showsTrack(action) || showsReleaseStatus(action) ? (
        <View style={styles.params}>
          {showsTrack(action) ? (
            <View style={styles.param}>
              <Text style={styles.paramLabel}>{tk("action.track")}</Text>
              <SegmentedControl<TrackName>
                size="sm"
                testID={`store-publish-parameter-${action.id}-track`}
                value={track}
                onValueChange={handleTrack}
                options={trackOptions}
                style={styles.paramControl}
              />
            </View>
          ) : null}
          {showsReleaseStatus(action) ? (
            <View style={styles.param}>
              <Text style={styles.paramLabel}>{tk("action.releaseStatus")}</Text>
              <SegmentedControl<ReleaseStatusName>
                size="sm"
                testID={`store-publish-parameter-${action.id}-release-status`}
                value={releaseStatus}
                onValueChange={handleReleaseStatus}
                options={releaseStatusOptions}
                style={styles.paramControl}
              />
            </View>
          ) : null}
        </View>
      ) : null}
      {optionNames.length > 0 ? (
        <View style={styles.options}>
          <Button
            variant="ghost"
            size="sm"
            onPress={handleToggleOptions}
            testID={`store-publish-options-${action.id}`}
            style={styles.optionsToggle}
          >
            {optionsToggleLabel}
          </Button>
          {expanded
            ? optionNames.map((name) => (
                <OptionField
                  key={name}
                  actionId={action.id}
                  name={name}
                  value={options[name]}
                  disabled={disabled}
                  onChange={handleOptionChange}
                />
              ))
            : null}
        </View>
      ) : null}
      {error ? (
        <Text style={styles.rowHint} accessibilityLiveRegion="polite">
          {localizeToolMessage(error, tk)}
        </Text>
      ) : null}
    </>
  );
}

const ActionRow = memo(function ActionRow({
  children,
  action,
  awaitingResponse,
  platform,
  track,
  releaseStatus,
  options,
  disabled,
  running,
  blocked,
  expanded,
  first,
  step,
  result,
  onRun,
  onTrackChange,
  onReleaseStatusChange,
  onToggleOptions,
  onOptionChange,
  onRecheck,
  onOpenSetup,
  onCheckAgain,
  waiting,
  primary,
  sharedNotice,
  uploads,
}: {
  /** Position in this group's checklist, shown until the step has run. */
  step: number;
  /** Another tool is running, so this one has to wait. */
  waiting: boolean;
  /** The only runnable action in its group carries the accent. */
  primary: boolean;
  /** The group already says what is missing above its rows. */
  sharedNotice: boolean;
  uploads: boolean;
  onOpenSetup: () => void;
  onCheckAgain: () => void;
  /** The confirmation for this row, when its Run is waiting on one. */
  children: ReactElement | null;
  action: PublishAction;
  awaitingResponse: boolean;
  platform: StorePlatform;
  track: TrackName;
  releaseStatus: ReleaseStatusName;
  options: Record<string, unknown>;
  disabled: boolean;
  running: boolean;
  blocked: boolean;
  expanded: boolean;
  first: boolean;
  result: ActionResult | undefined;
  onRun: (id: FastlaneActionId) => void;
  onTrackChange: (id: FastlaneActionId, value: TrackName) => void;
  onReleaseStatusChange: (id: FastlaneActionId, value: ReleaseStatusName) => void;
  onToggleOptions: (id: FastlaneActionId) => void;
  onOptionChange: (id: FastlaneActionId, name: ParameterName, value: unknown) => void;
  onRecheck: (id: FastlaneActionId) => void;
}): ReactElement {
  const tk = useToolkitText();
  const label = actionText(tk, action, "label");
  const handleRun = useCallback(() => onRun(action.id), [onRun, action.id]);
  const handleRecheck = useCallback(() => onRecheck(action.id), [onRecheck, action.id]);
  const parameters = toolParameters(action.parameters, { track, releaseStatus, options }, platform);
  // An unknown outcome has to be settled at the destination before another run.
  const uncertain = result?.status === "unknown";
  // A control that cannot run is not shown; what it waits for is said instead.
  const runnable = !blocked && !uncertain && !action.unmet;
  const hasSettings =
    showsTrack(action) || showsReleaseStatus(action) || optionalParameters(action).length > 0;
  const runButton = (
    <RunButton
      id={action.id}
      label={label}
      running={running}
      primary={primary && !children}
      uploads={uploads}
      disabled={disabled || Boolean(parameters.error)}
      onPress={handleRun}
    />
  );
  return (
    <View style={[styles.row, !first && settingsStyles.rowBorder]}>
      <View style={styles.rowHead}>
        {/* A checklist mark: the step's number until it has run, then a tick. */}
        <StepMark step={step} completed={result?.status === "completed"} />
        <View style={styles.rowText}>
          <Text style={styles.rowLabel}>{label}</Text>
          <Text style={styles.rowHint} numberOfLines={2}>
            {actionText(tk, action, "hint")}
          </Text>
        </View>
        {runnable && !hasSettings ? runButton : null}
      </View>
      {blocked ? <Text style={styles.rowHint}>{tk("action.blocked")}</Text> : null}
      {action.unmet && !sharedNotice ? (
        <RequirementNotice
          message={action.unmet}
          testID={`store-publish-unmet-${action.id}`}
          disabled={disabled}
          onOpenSetup={onOpenSetup}
          onCheckAgain={onCheckAgain}
        />
      ) : null}
      {runnable ? (
        <ActionSettings
          action={action}
          track={track}
          releaseStatus={releaseStatus}
          options={options}
          expanded={expanded}
          disabled={disabled}
          error={parameters.error}
          onTrackChange={onTrackChange}
          onReleaseStatusChange={onReleaseStatusChange}
          onToggleOptions={onToggleOptions}
          onOptionChange={onOptionChange}
        />
      ) : null}
      {runnable && waiting ? <Text style={styles.rowHint}>{tk("action.waiting")}</Text> : null}
      {runnable && hasSettings ? runButton : null}
      {children}
      <ActionOutcome
        id={action.id}
        result={result}
        awaitingResponse={awaitingResponse}
        onRecheck={handleRecheck}
        onOpenSetup={onOpenSetup}
      />
    </View>
  );
});

const ScaffoldRow = memo(function ScaffoldRow({
  item,
  disabled,
  first,
  onWrite,
  result,
  children,
}: {
  /** This starter's preview, while it is open. */
  children: ReactElement | null;
  result?: string;
  item: ToolScaffold;
  disabled: boolean;
  first: boolean;
  onWrite: (id: ScreenshotScaffoldId) => void;
}): ReactElement {
  const tk = useToolkitText();
  const handleWrite = useCallback(() => onWrite(item.id), [onWrite, item.id]);
  return (
    <View
      style={[styles.row, !first && settingsStyles.rowBorder]}
      testID={`store-publish-scaffold-row-${item.id}`}
      {...(Platform.OS === "web" ? { tabIndex: -1 } : {})}
    >
      <View style={styles.rowHead}>
        <View style={styles.rowText}>
          <Text style={styles.rowLabel}>{item.label}</Text>
          <Text style={styles.rowHint}>
            {item.exists
              ? tk("scaffold.presentAt", { path: item.path })
              : tk("scaffold.starterFor", { path: item.path })}
          </Text>
        </View>
        {item.exists ? <StatusBadge label={tk("scaffold.present")} /> : null}
        {!item.exists && !item.unmet && item.content ? (
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            onPress={handleWrite}
            testID={`store-publish-scaffold-${item.id}`}
            style={styles.toolAction}
          >
            {tk("scaffold.preview")}
          </Button>
        ) : null}
      </View>
      {item.unmet ? (
        <Text style={styles.rowHint}>{localizeToolMessage(item.unmet, tk)}</Text>
      ) : null}
      {!item.content && !item.exists ? (
        <Text style={styles.rowHint}>{tk("scaffold.updateAmble")}</Text>
      ) : null}
      {result ? (
        <Text style={styles.rowHint} accessibilityLiveRegion="polite">
          {localizeToolMessage(result, tk)}
        </Text>
      ) : null}
      {children}
    </View>
  );
});

function SigningCredentialsCard({
  repoRevision,
  passwordRevision,
  saving,
  repo,
  password,
  message,
  onRepoChange,
  onPasswordChange,
  onSaveRepo,
  onSavePassword,
}: {
  repoRevision: number;
  passwordRevision: number;
  saving: boolean;
  repo: string;
  password: string;
  message: string;
  onRepoChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSaveRepo: () => void;
  onSavePassword: () => void;
}): ReactElement {
  const tk = useToolkitText();
  const repoPlaceholder = '{"url":"git@example.com:certs.git","branch":"main"}';
  return (
    <View style={styles.group}>
      <Text style={styles.sectionLabel}>{tk("signing.title")}</Text>
      <View style={styles.card}>
        <Text style={styles.cardHint}>{tk("signing.stored")}</Text>
        <Text style={styles.paramLabel}>{tk("signing.repoJson")}</Text>
        <FormTextInput
          key={`repo-${repoRevision}`}
          initialValue={repo}
          editable={!saving}
          onChangeText={onRepoChange}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={repoPlaceholder}
          accessibilityLabel={tk("signing.repoJson")}
          testID="store-publish-signing-repo-input"
          style={styles.monoInput}
        />
        {repo.trim().length > 0 ? (
          <Button
            variant="secondary"
            size="sm"
            onPress={onSaveRepo}
            disabled={saving}
            testID="store-publish-signing-repo-save"
            style={styles.cardAction}
          >
            {tk("signing.saveRepo")}
          </Button>
        ) : null}
        <Text style={styles.paramLabel}>{tk("signing.matchPassword")}</Text>
        <FormTextInput
          key={`password-${passwordRevision}`}
          initialValue={password}
          editable={!saving}
          onChangeText={onPasswordChange}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={tk("signing.matchPassword")}
          testID="store-publish-signing-password-input"
          style={styles.input}
        />
        {password.trim().length > 0 ? (
          <Button
            variant="secondary"
            size="sm"
            onPress={onSavePassword}
            disabled={saving}
            testID="store-publish-signing-password-save"
            style={styles.cardAction}
          >
            {tk("signing.savePassword")}
          </Button>
        ) : null}
        {message ? (
          <Text style={styles.message} accessibilityLiveRegion="polite">
            {localizeToolMessage(message, tk)}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The optional fastlane tools: every curated action the host advertises for the chosen store,
 * grouped by job, plus screenshot scaffolding and iOS code-signing credentials. Actions that
 * need a Play track collect it inline before Run is enabled.
 */
function ScaffoldPreview({
  preview,
  disabled,
  onCancel,
  onConfirm,
}: {
  preview: ToolScaffold | null;
  disabled: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}): ReactElement | null {
  const tk = useToolkitText();
  useEffect(() => {
    if (preview)
      (globalThis as { document?: Document }).document
        ?.querySelector<HTMLElement>('[data-testid="store-publish-scaffold-cancel"]')
        ?.focus();
  }, [preview]);
  if (!preview) return null;
  return (
    <View style={styles.preview} testID="store-publish-scaffold-preview">
      <Text accessibilityRole="header" style={styles.cardTitle}>
        {tk("scaffold.createTitle", { path: preview.path })}
      </Text>
      <Text style={styles.cardHint}>{tk("scaffold.previewHint")}</Text>
      <Text selectable style={styles.previewCode}>
        {preview.content}
      </Text>
      <View style={styles.chipRow}>
        <Button
          variant="outline"
          size="sm"
          onPress={onCancel}
          testID="store-publish-scaffold-cancel"
        >
          {tk("common.cancel")}
        </Button>
        <Button
          variant="default"
          size="sm"
          disabled={disabled}
          onPress={onConfirm}
          testID="store-publish-scaffold-confirm"
        >
          {tk("scaffold.createFile")}
        </Button>
      </View>
    </View>
  );
}

const ToolGroupTab = memo(function ToolGroupTab({
  group,
  selected,
  onSelect,
  onNavigate,
}: {
  group: ActionGroup;
  selected: ActionGroup | null;
  onSelect: (group: ActionGroup) => void;
  onNavigate: ReturnType<typeof radioKeyHandler>;
}): ReactElement {
  const tk = useToolkitText();
  const active = group === selected;
  const accessibilityState = useMemo(() => ({ selected: active }), [active]);
  const handleSelect = useCallback(() => onSelect(group), [group, onSelect]);
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={accessibilityState}
      tabIndex={radioTabIndex(selected, group)}
      {...(Platform.OS === "web" ? { onKeyDown: onNavigate } : {})}
      testID={`store-publish-tools-anchor-${groupSlug(group)}`}
      onPress={handleSelect}
      style={[styles.navItem, active && styles.navItemActive]}
    >
      {groupIcon(group, active)}
      <Text style={[styles.navLabel, active && styles.navLabelActive]}>
        {tk(`groups.${GROUP_KEYS[group]}.label`)}
      </Text>
    </Pressable>
  );
});

export function ReleaseToolsPage(props: {
  serverId: string;
  cwd: string;
  platform: StorePlatform;
  onBack: () => void;
  model?: ReleaseToolsModel;
  visible?: boolean;
}): ReactElement {
  return (
    <ScopedReleaseToolsPage
      key={JSON.stringify([props.serverId, props.cwd])}
      {...props}
      visible={props.visible !== false}
    />
  );
}

function selectedToolGroup(
  active: string | null,
  groups: readonly ActionGroup[],
): ActionGroup | null {
  if (active && groups.includes(active as ActionGroup)) return active as ActionGroup;
  return groups[0] ?? null;
}
/** The one requirement every action in a group waits for, when there are several. */
function sharedRequirement(actions: readonly PublishAction[]): string | undefined {
  const first = actions[0]?.unmet;
  if (actions.length < 2 || !first) return undefined;
  return actions.every((action) => action.unmet === first) ? first : undefined;
}

function blockedToolAction(action: PublishAction, platform: StorePlatform): boolean {
  if (!collectableParameters(action)) return true;
  return (
    action.id === "screenshots.frame" &&
    platform === "android" &&
    !action.parameters.includes("screenshotPlatform")
  );
}

function ScopedReleaseToolsPage({
  serverId,
  cwd,
  platform,
  onBack,
  model: provided,
  visible,
}: {
  serverId: string;
  cwd: string;
  platform: StorePlatform;
  onBack: () => void;
  model?: ReleaseToolsModel;
  visible: boolean;
}): ReactElement {
  const tk = useToolkitText();
  const { t } = useTranslation();
  const { model, state } = useReleaseToolsModel(serverId, cwd, provided, true, visible);
  const {
    scaffolds: allScaffolds,
    runningId,
    message,
    results,
    expandedId,
    activeGroup,
    signingRepo,
    signingPassword,
    signingMessage,
  } = state;
  const catalog = useMemo(
    () => (state.catalog === null ? ACTIONS : fromCatalog(state.catalog)),
    [state.catalog],
  );
  const scaffolds = useMemo(
    () => allScaffolds.filter((item) => item.id.startsWith(`${platform}-`)),
    [allScaffolds, platform],
  );
  const [pending, setPending] = useState<{
    action: PublishAction;
    parameters: FastlaneActionParameters;
  } | null>(null);
  const [preview, setPreview] = useState<ToolScaffold | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const handleRun = useCallback(
    (id: FastlaneActionId) => {
      const action = catalog.find((entry) => entry.id === id);
      if (
        !action ||
        action.unmet ||
        state.loading ||
        state.runningId ||
        state.writing ||
        state.saving ||
        state.results[id]?.status === "unknown"
      )
        return;
      const draft = state.drafts[id] ?? EMPTY_TOOL_DRAFT;
      const input = toolParameters(action.parameters, draft, platform);
      if (input.error) return;
      if (effectiveRisk(action, draft.track, draft.releaseStatus, draft.options) === "irreversible")
        setPending({ action, parameters: input.parameters });
      else void model.run(id, input.parameters);
    },
    [catalog, state, platform, model],
  );
  const cancelPending = useCallback(() => setPending(null), []);
  const confirmPending = useCallback(() => {
    if (!pending) return;
    void model.run(pending.action.id, pending.parameters);
    setPending(null);
  }, [pending, model]);
  const handleWriteScaffold = useCallback(
    (id: ScreenshotScaffoldId) => {
      const item = scaffolds.find((entry) => entry.id === id);
      if (item && !item.exists && !item.unmet && item.content) setPreview(item);
    },
    [scaffolds],
  );
  const cancelPreview = useCallback(() => {
    if (preview)
      (globalThis as { document?: Document }).document
        ?.querySelector<HTMLElement>(`[data-testid="store-publish-scaffold-${preview.id}"]`)
        ?.focus();
    setPreview(null);
  }, [preview]);
  const confirmPreview = useCallback(() => {
    if (!preview) return;
    const id = preview.id;
    void model.writeScaffold(preview).then((written) => {
      if (written && mounted.current)
        (globalThis as { document?: Document }).document
          ?.querySelector<HTMLElement>(`[data-testid="store-publish-scaffold-row-${id}"]`)
          ?.focus();
      return written;
    });
    setPreview(null);
  }, [preview, model]);
  const handleOptionChange = useCallback(
    (id: FastlaneActionId, name: ParameterName, value: unknown) => model.setOption(id, name, value),
    [model],
  );
  const handleRecheck = useCallback((id: FastlaneActionId) => model.recheck(id), [model]);
  const refresh = useCallback(() => model.recheck(), [model]);
  const handleCheckAgain = useCallback(() => model.recheck(), [model]);
  const handleTrackChange = useCallback(
    (id: FastlaneActionId, track: TrackName) => model.setDraft(id, { track }),
    [model],
  );
  const handleReleaseStatusChange = useCallback(
    (id: FastlaneActionId, releaseStatus: ReleaseStatusName) =>
      model.setDraft(id, { releaseStatus }),
    [model],
  );
  const toggleOptions = useCallback((id: FastlaneActionId) => model.toggleOptions(id), [model]);
  const handleRepoChange = useCallback((value: string) => model.setSigningRepo(value), [model]);
  const handlePasswordChange = useCallback(
    (value: string) => model.setSigningPassword(value),
    [model],
  );
  const handleSaveRepo = useCallback(() => {
    void model.saveSigning("signing-repo");
  }, [model]);
  const handleSavePassword = useCallback(() => {
    void model.saveSigning("match-password");
  }, [model]);
  const actions = useMemo(() => visibleActions(catalog, platform), [catalog, platform]);
  const busy = !state.connected || runningId !== null || state.writing || state.saving;
  const visibleGroups = useMemo(
    () =>
      GROUP_ORDER.filter(
        (group) =>
          actions.some((action) => action.group === group) ||
          (group === "Screenshots" && scaffolds.length > 0),
      ),
    [actions, scaffolds.length],
  );
  const reduceMotion = useReducedMotion();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // One group at a time keeps the page from reading as a wall of controls. Every group stays
  // reachable from the nav; the selected group is derived so a platform change can never leave
  // the page pointing at a group this store does not have.
  const selectedGroup = selectedToolGroup(activeGroup, visibleGroups);
  const groupActions = useMemo(
    () => (selectedGroup ? actions.filter((action) => action.group === selectedGroup) : []),
    [actions, selectedGroup],
  );
  const showScaffolds = selectedGroup === "Screenshots" && scaffolds.length > 0;
  // When every action here waits for the same thing, say it once above them.
  const sharedUnmet = sharedRequirement(groupActions);
  const runnableCount = groupActions.filter(
    (action) => !action.unmet && !blockedToolAction(action, platform),
  ).length;
  const completedCount = groupActions.filter(
    (action) => results[action.id]?.status === "completed",
  ).length;
  const showNav = visibleGroups.length > 1;
  const selectGroup = useCallback(
    (group: ActionGroup) => {
      model.setGroup(group);
      scrollRef.current?.scrollTo({ y: 0, animated: !reduceMotion });
    },
    [reduceMotion, model],
  );
  const navigateGroups = radioKeyHandler({
    keys: visibleGroups,
    selectedKey: selectedGroup,
    onSelect: (key) => selectGroup(key as ActionGroup),
    focus: (key) => {
      (globalThis as { document?: Document }).document
        ?.querySelector<HTMLElement>(
          `[data-testid="store-publish-tools-anchor-${groupSlug(key as ActionGroup)}"]`,
        )
        ?.focus();
    },
  });

  return (
    <ScrollView ref={scrollRef} style={styles.scroller} testID="store-publish-tools-page">
      <View style={styles.body}>
        <View style={styles.topBar}>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={ArrowLeft}
            onPress={onBack}
            testID="store-publish-tools-back"
          >
            {tk("common.back")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || state.loading}
            onPress={refresh}
            testID="store-publish-tools-refresh"
          >
            {state.loading ? tk("page.checkingSetup") : tk("page.checkSetup")}
          </Button>
        </View>
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={styles.heading}>
            {tk("tools.title")}
          </Text>
          <Text style={styles.rowHint}>{tk("page.intro")}</Text>
        </View>
        {!state.connected ? (
          <Alert variant="warning" description={tk("page.disconnected")} />
        ) : null}
        {message ? (
          <Alert variant="warning" description={localizeToolMessage(message, tk)} />
        ) : null}
        {state.projectCodeConsent?.status === "required" ||
        state.projectCodeConsent?.status === "stale" ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t("storePublish.consent.title")}</Text>
            <Text style={styles.status}>{t("storePublish.consent.body")}</Text>
            <Button
              variant="default"
              size="sm"
              disabled={busy || state.consentBusy}
              onPress={model.grantProjectCodeConsent}
              testID="store-publish-tools-consent"
              style={styles.cardAction}
            >
              {t("storePublish.consent.action")}
            </Button>
            {state.consentMessage ? (
              <Text style={styles.status}>{localizeToolMessage(state.consentMessage, tk)}</Text>
            ) : null}
          </View>
        ) : null}
        {showNav ? (
          <View
            style={styles.groupNav}
            accessibilityRole="tablist"
            accessibilityLabel={tk("page.groupsLabel")}
          >
            {visibleGroups.map((group) => (
              <ToolGroupTab
                key={group}
                group={group}
                selected={selectedGroup}
                onSelect={selectGroup}
                onNavigate={navigateGroups}
              />
            ))}
          </View>
        ) : null}
        <View style={styles.groupContent}>
          {selectedGroup ? (
            <View style={styles.groupHead}>
              <Text style={styles.rowHint} numberOfLines={2}>
                {tk(`groups.${GROUP_KEYS[selectedGroup]}.description`)}
              </Text>
              {selectedGroup === "TestFlight" ? (
                <Text style={styles.rowHint} numberOfLines={2}>
                  {tk("page.testflightNote")}
                </Text>
              ) : null}
              {groupActions.length > 0 ? (
                <GroupProgress completed={completedCount} total={groupActions.length} />
              ) : null}
            </View>
          ) : null}
          {showScaffolds ? (
            <View style={styles.groupCard}>
              {scaffolds.map((item, index) => (
                <ScaffoldRow
                  key={item.id}
                  item={item}
                  first={index === 0}
                  disabled={busy}
                  onWrite={handleWriteScaffold}
                  result={state.scaffoldResults[item.id]}
                >
                  {preview?.id === item.id ? (
                    <ScaffoldPreview
                      preview={preview}
                      disabled={busy}
                      onCancel={cancelPreview}
                      onConfirm={confirmPreview}
                    />
                  ) : null}
                </ScaffoldRow>
              ))}
            </View>
          ) : null}
          {selectedGroup === "Code signing" && platform === "ios" ? (
            <SigningCredentialsCard
              repoRevision={state.signingRepoRevision}
              passwordRevision={state.signingPasswordRevision}
              saving={busy}
              repo={signingRepo}
              password={signingPassword}
              message={signingMessage}
              onRepoChange={handleRepoChange}
              onPasswordChange={handlePasswordChange}
              onSaveRepo={handleSaveRepo}
              onSavePassword={handleSavePassword}
            />
          ) : null}
          {sharedUnmet ? (
            <View style={styles.card}>
              <RequirementNotice
                message={sharedUnmet}
                testID="store-publish-unmet-group"
                disabled={busy || state.loading}
                onOpenSetup={onBack}
                onCheckAgain={handleCheckAgain}
              />
            </View>
          ) : null}
          {groupActions.length > 0 || !showScaffolds ? (
            <View
              style={styles.groupCard}
              testID={
                selectedGroup
                  ? `store-publish-tools-group-${groupSlug(selectedGroup)}`
                  : "store-publish-tools-empty"
              }
            >
              {groupActions.map((action, index) => {
                const draft = state.drafts[action.id] ?? EMPTY_TOOL_DRAFT;
                return (
                  <ActionRow
                    key={action.id}
                    action={action}
                    step={index + 1}
                    awaitingResponse={Boolean(state.pendingRuns[action.id])}
                    platform={platform}
                    track={draft.track}
                    releaseStatus={draft.releaseStatus}
                    options={draft.options}
                    disabled={busy || state.loading}
                    running={runningId === action.id}
                    waiting={runningId !== null && runningId !== action.id}
                    primary={runnableCount === 1}
                    sharedNotice={Boolean(sharedUnmet)}
                    uploads={selectedGroup === "Upload" || selectedGroup === "TestFlight"}
                    blocked={blockedToolAction(action, platform)}
                    expanded={expandedId === action.id}
                    first={index === 0}
                    result={results[action.id]}
                    onRun={handleRun}
                    onTrackChange={handleTrackChange}
                    onReleaseStatusChange={handleReleaseStatusChange}
                    onToggleOptions={toggleOptions}
                    onOptionChange={handleOptionChange}
                    onRecheck={handleRecheck}
                    onOpenSetup={onBack}
                    onCheckAgain={handleCheckAgain}
                  >
                    {pending?.action.id === action.id ? (
                      <ActionConfirmation
                        title={tk("irreversible.confirmTitle", {
                          label: actionText(tk, pending.action, "label"),
                        })}
                        description={irreversibleDescription(
                          pending.action,
                          pending.parameters.track ?? "internal",
                          pending.parameters.releaseStatus ?? "draft",
                          tk,
                        )}
                        onCancel={cancelPending}
                        onConfirm={confirmPending}
                      />
                    ) : null}
                  </ActionRow>
                );
              })}
              {groupActions.length === 0 ? (
                <View style={styles.row}>
                  <Text style={styles.rowHint}>{tk("page.noActions")}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          {selectedGroup === "Screenshots" ? (
            <ScreenshotGuide key={platform} platform={platform} />
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  targetControl: { backgroundColor: "transparent" },
  scroller: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  body: {
    gap: theme.spacing[4],
    padding: theme.spacing[4],
  },
  topBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  intro: { gap: theme.spacing[1] },
  heading: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  status: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foregroundMuted,
    lineHeight: theme.fontSize.base * 1.5,
  },
  groupNav: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1],
  },
  navItem: {
    minHeight: bySizing({ touch: 44, pointer: 32 }),
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.full,
  },
  navItemActive: {
    backgroundColor: theme.colors.interactionHighlight,
  },
  navLabel: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foregroundMuted,
  },
  navLabelActive: {
    color: theme.colors.foreground,
  },
  groupContent: { minWidth: 0, gap: theme.spacing[3] },
  group: { gap: theme.spacing[2] },
  sectionLabel: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foregroundMuted,
    marginLeft: theme.spacing[1],
  },
  groupCard: {
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  card: {
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  cardHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
  },
  cardText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  cardTitle: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  cardHint: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  cardAction: { alignSelf: "flex-start" },
  groupHead: { gap: theme.spacing[2] },
  progress: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    alignSelf: "flex-start",
  },
  progressText: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  row: {
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    gap: theme.spacing[3],
  },
  // Fixed rail so every step's mark lines up, ticked or numbered.
  stepMark: {
    width: ICON_SIZE.md,
    height: ICON_SIZE.md,
    alignItems: "center",
    justifyContent: "center",
  },
  stepMarkText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    fontVariant: ["tabular-nums"],
  },
  rowHead: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  rowText: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 200,
    minWidth: 0,
    gap: theme.spacing[1],
  },
  toolAction: { alignSelf: "flex-start" },
  rowLabel: {
    maxWidth: "100%",
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  rowHint: {
    maxWidth: "100%",
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  params: { gap: theme.spacing[2] },
  param: { gap: theme.spacing[1] },
  // Let the Track / Release status segments wrap inside the card instead of clipping at 390.
  paramControl: { flexWrap: "wrap" },
  paramLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  options: { gap: theme.spacing[2] },
  optionsToggle: { alignSelf: "flex-start" },
  requirement: { gap: theme.spacing[2] },
  requirementLead: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  requirementText: {
    flex: 1,
    minWidth: 0,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  result: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface0,
  },
  // The badge hugs its label instead of stretching across the result block.
  badgeRow: { flexDirection: "row" },
  resultMessage: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  resultValue: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
  },
  optionText: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  optionField: { gap: theme.spacing[1] },
  optionLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  optionHint: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  optionInput: {
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  optionTextArea: {
    minHeight: 72,
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    textAlignVertical: "top",
  },
  bodyStrong: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  bodyText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foregroundMuted,
    lineHeight: theme.fontSize.base * 1.5,
  },
  message: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  preview: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface0,
  },
  previewCode: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  mono: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    marginTop: theme.spacing[1],
  },
  monoInput: {
    minHeight: 72,
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    textAlignVertical: "top",
  },
  input: {
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: theme.borderRadius.base,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    alignItems: "center",
    justifyContent: "center",
  },
  radioSelected: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accent,
  },
  toolsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  toolsText: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  toolsTitle: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  toolsHint: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  ack: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[1],
  },
  ackBox: {
    width: 20,
    height: 20,
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    alignItems: "center",
    justifyContent: "center",
  },
  ackBoxChecked: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accent,
  },
  ackText: {
    flex: 1,
    minWidth: 0,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  chip: {
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  chipSelected: {
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.accentTint,
  },
  chipDisabled: {
    opacity: 0.5,
  },
  chipText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  chipTextSelected: {
    color: theme.colors.foreground,
  },
  centered: {
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[6],
  },
}));
