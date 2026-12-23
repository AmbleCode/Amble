import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import {
  createLocalPublishModel,
  type LocalPublishModel,
} from "@/features/store-publishing/local-publish/state/index";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import CircleHelp from "lucide-react-native/icons/circle-question-mark";
import ExternalLinkIcon from "lucide-react-native/icons/external-link";
import FolderTree from "lucide-react-native/icons/folder-tree";
import GitBranch from "lucide-react-native/icons/git-branch";
import Rocket from "lucide-react-native/icons/rocket";
import { HEADER_CONTROL_HEIGHT } from "@/components/ui/control-geometry";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { usePaneContext, usePaneFocus } from "@/panels/pane-context";
import { definePanel } from "@/panels/panel-registry";
import { useWorkspaceDirectory } from "@/stores/session-store-hooks";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  Combobox,
  ComboboxItem,
  type ComboboxOption,
  type ComboboxProps,
} from "@/components/ui/combobox";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { ScrollView } from "@/components/ui/scroll-view";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { Alert } from "@/components/ui/alert";
import { FormTextInput } from "@/components/ui/form-field";
import { iconButtonChromeStyle } from "@/components/ui/icon-button-chrome";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import { AppleMarkIcon, GooglePlayMarkIcon } from "@/components/icons/platform-mark-icons";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { useSessionStore } from "@/stores/session-store";
import {
  hasPublishPermission,
  useStorePublishAvailability,
} from "@/features/store-publishing/publish-availability";
import { useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import { openExternalUrl } from "@/utils/open-external-url";
import { useReleaseToolsModel } from "./use-release-tools-model";
import type { ReleaseToolsModel } from "./release-tools-model";
import type { ReleasePrerequisite } from "@getpaseo/protocol/store-submission";
import { ReleaseReview, androidReleaseResult } from "./release-review";
import { radioKeyHandler, radioTabIndex, type RadioKeyEvent } from "./radio-keyboard";
import { StorePublishGraphic } from "./store-publish-graphic";
import {
  guideTopicFor,
  localizedStoreGuideTopic,
  storeGuideTopic,
  type StoreGuideLink,
  type StoreGuideTopicId,
} from "./walkthrough-content";
import { useStorePublish, type StoreInstallRecipeId } from "./use-store-publish";
import { localizePublishText } from "./publish-errors";
import {
  canChoosePublishBranch,
  credentialError,
  identityError,
  type PublishTarget,
} from "./publish-model";
import {
  CustomScriptPanel,
  DesktopReleasePanel,
  ReleaseToolsPage,
  ReleaseToolsRow,
  StoreTargetControl,
} from "./store-publish-toolkit";
import { WebReleasePanel } from "./web-release";
import { SetupAssistantRow } from "../setup-assistant";

// Theme-reactive leaf icons. `withUnistyles` keeps the icon's themed `color` on the
// native update path instead of re-rendering the wizard through a theme hook.
const ThemedCheck = withUnistyles(Check);
const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedCircleAlert = withUnistyles(CircleAlert);
const ThemedCircleCheck = withUnistyles(CircleCheck);
const ThemedCircleHelp = withUnistyles(CircleHelp);

const ThemedFolderTree = withUnistyles(FolderTree);
const ThemedGitBranch = withUnistyles(GitBranch);
const ThemedRocket = withUnistyles(Rocket);
const ThemedExternalLinkIcon = withUnistyles(ExternalLinkIcon);
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);

const storeMarkColorMapping = (theme: Theme) => ({ color: theme.colors.foreground });
const onAccentColorMapping = (theme: Theme) => ({ color: theme.colors.accentForeground });
const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const accentColorMapping = (theme: Theme) => ({ color: theme.colors.accent });
const accentBrightColorMapping = (theme: Theme) => ({ color: theme.colors.accentBright });
const successColorMapping = (theme: Theme) => ({ color: theme.colors.statusSuccess });
const warningColorMapping = (theme: Theme) => ({ color: theme.colors.statusWarning });

type StorePlatform = "ios" | "android";

const SHEET_SNAP_POINTS = ["88%"];
type PublishPresentation = "sheet" | "panel";
const noop = () => {};
const PUBLISH_STEPS = ["setup", "review", "publish"] as const;

const STEP_RELEASE = 3;

/** Known host prerequisite prose translated by id; unknown text falls back to the host string. */
function localizedPrerequisite(
  t: TFunction,
  item: ReleasePrerequisite,
): { label: string; detail: string; fix: string | null } {
  return {
    label: localizePublishText(t, item.label),
    detail: localizePublishText(t, item.detail),
    fix: item.fix === null ? null : localizePublishText(t, item.fix),
  };
}

/** A horizontal three-step tracker so the wizard always shows where it is. */
function StepIndicator({ current }: { current: number }): ReactElement {
  const { t } = useTranslation();
  const accessibilityValue = useMemo(
    () => ({ min: 1, max: PUBLISH_STEPS.length, now: current }),
    [current],
  );
  return (
    <View
      style={styles.stepper}
      accessibilityRole="progressbar"
      accessibilityValue={accessibilityValue}
    >
      {PUBLISH_STEPS.map((stepKey, index) => {
        const label = t(`storePublish.steps.${stepKey}`);
        const step = index + 1;
        const completed = step < current;
        const active = step === current;
        const reached = step <= current;
        return (
          <View key={stepKey} style={styles.stepItem}>
            <View style={styles.stepRail}>
              <View
                style={[
                  styles.stepConnector,
                  index === 0 && styles.stepConnectorHidden,
                  reached && styles.stepConnectorDone,
                ]}
              />
              <View
                style={[
                  styles.stepDot,
                  completed && styles.stepDotDone,
                  active && styles.stepDotActive,
                ]}
              >
                {completed ? (
                  <ThemedCheck
                    size={ICON_SIZE.xs}
                    strokeWidth={3}
                    uniProps={onAccentColorMapping}
                  />
                ) : (
                  <Text style={[styles.stepNumber, active && styles.stepNumberActive]}>{step}</Text>
                )}
              </View>
              <View
                style={[
                  styles.stepConnector,
                  index === PUBLISH_STEPS.length - 1 && styles.stepConnectorHidden,
                  step < current && styles.stepConnectorDone,
                ]}
              />
            </View>
            <Text style={[styles.stepLabel, reached && styles.stepLabelActive]} numberOfLines={1}>
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function StoreMark({
  platform,
  size,
  color,
}: {
  platform: StorePlatform;
  size: number;
  color?: string;
}): ReactElement {
  return platform === "android" ? (
    <GooglePlayMarkIcon size={size} color={color} />
  ) : (
    <AppleMarkIcon size={size} color={color} />
  );
}

const ThemedStoreMark = withUnistyles(StoreMark);

/** A store as a selectable card: brand mark, name, and what it publishes. */
function StoreCard({
  platform,
  name,
  tagline,
  selected,
  onPress,
  onKeyDown,
  tabIndex,
  focusRef,
  disabled = false,
  testID,
}: {
  platform: StorePlatform;
  name: string;
  tagline: string;
  selected: boolean;
  onPress: () => void;
  onKeyDown?: (event: RadioKeyEvent) => void;
  tabIndex?: -1 | 0;
  focusRef?: (node: { focus?: () => void } | null) => void;
  disabled?: boolean;
  testID: string;
}): ReactElement {
  // role="radio" conveys state through aria-checked; aria-selected is not read for radios.
  const accessibilityState = useMemo(() => ({ checked: selected }), [selected]);
  const compact = useIsCompactFormFactor();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={accessibilityState}
      aria-checked={selected}
      testID={testID}
      onPress={onPress}
      {...(isWeb && onKeyDown && !disabled ? { onKeyDown } : {})}
      tabIndex={disabled ? -1 : tabIndex}
      ref={focusRef as never}
      disabled={disabled}
      style={[
        styles.storeCard,
        compact && styles.storeCardCompact,
        selected && styles.storeCardSelected,
      ]}
    >
      <View
        style={[
          styles.storeGlyph,
          compact && styles.storeGlyphCompact,
          selected && styles.storeGlyphSelected,
        ]}
      >
        <ThemedStoreMark platform={platform} size={22} uniProps={storeMarkColorMapping} />
      </View>
      <View style={styles.storeText}>
        <Text style={styles.storeName}>{name}</Text>
        <Text style={styles.storeTagline}>{tagline}</Text>
      </View>
      <View
        style={[
          styles.storeCheck,
          compact && styles.storeCheckCompact,
          selected && styles.storeCheckSelected,
        ]}
      >
        {selected ? (
          <ThemedCheck size={ICON_SIZE.xs} strokeWidth={3} uniProps={onAccentColorMapping} />
        ) : null}
      </View>
    </Pressable>
  );
}

/** A source choice as a radio row: leading icon, title, and an explanation. */
function SourceOption({
  icon,
  title,
  hint,
  selected,
  onPress,
  onKeyDown,
  tabIndex,
  focusRef,
  disabled = false,
  testID,
}: {
  icon: "tree" | "branch";
  title: string;
  hint: string;
  selected: boolean;
  onPress: () => void;
  onKeyDown?: (event: RadioKeyEvent) => void;
  tabIndex?: -1 | 0;
  focusRef?: (node: { focus?: () => void } | null) => void;
  disabled?: boolean;
  testID: string;
}): ReactElement {
  const accessibilityState = useMemo(() => ({ checked: selected }), [selected]);
  const compact = useIsCompactFormFactor();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={accessibilityState}
      aria-checked={selected}
      testID={testID}
      onPress={onPress}
      {...(isWeb && onKeyDown && !disabled ? { onKeyDown } : {})}
      tabIndex={disabled ? -1 : tabIndex}
      ref={focusRef as never}
      disabled={disabled}
      style={[styles.option, compact && styles.optionCompact, selected && styles.optionSelected]}
    >
      <View
        style={[
          styles.optionGlyph,
          compact && styles.optionGlyphCompact,
          selected && styles.optionGlyphSelected,
        ]}
      >
        {icon === "tree" ? (
          <ThemedFolderTree size={ICON_SIZE.md} uniProps={mutedColorMapping} />
        ) : (
          <ThemedGitBranch size={ICON_SIZE.md} uniProps={mutedColorMapping} />
        )}
      </View>
      <View style={styles.optionText}>
        <Text style={styles.optionTitle}>{title}</Text>
        <Text style={styles.optionHint}>{hint}</Text>
      </View>
      <View style={[styles.radio, selected && styles.radioSelected]}>
        {selected ? (
          <ThemedCheck size={ICON_SIZE.xs} strokeWidth={3} uniProps={onAccentColorMapping} />
        ) : null}
      </View>
    </Pressable>
  );
}

/**
 * The branch a branch release picks from. The list arrives with the host's inspect
 * response, so the wizard shows the host's real branches rather than reading git itself.
 */
function BranchPicker({
  branch,
  branches,
  loading,
  error,
  onSelectBranch,
  disabled = false,
}: {
  branch: string | null;
  branches: string[];
  loading: boolean;
  error: string;
  onSelectBranch: (branch: string) => void;
  disabled?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  if (loading) {
    return (
      <View style={styles.branchStatus}>
        <ThemedLoadingSpinner size="small" uniProps={mutedColorMapping} />
        <Text style={styles.status}>{t("storePublish.branch.loading")}</Text>
      </View>
    );
  }
  if (error) {
    return (
      <Text accessibilityRole="alert" style={styles.branchError}>
        {error}
      </Text>
    );
  }
  if (branches.length === 0) {
    return <Text style={styles.branchStatusText}>{t("storePublish.branch.none")}</Text>;
  }
  return (
    <SearchableBranchSelect
      branch={branch}
      branches={branches}
      disabled={disabled}
      onSelectBranch={onSelectBranch}
    />
  );
}

/** A scrollable branch list with a search box, so a long list of branches stays easy to pick from. */
function SearchableBranchSelect({
  branch,
  branches,
  disabled,
  onSelectBranch,
}: {
  branch: string | null;
  branches: string[];
  disabled: boolean;
  onSelectBranch: (branch: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<View>(null);
  const handleOpen = useCallback(() => setOpen(true), []);
  const options = useMemo<ComboboxOption[]>(
    () => branches.map((name) => ({ id: name, label: name })),
    [branches],
  );
  const leading = useMemo(
    () => <ThemedGitBranch size={ICON_SIZE.sm} uniProps={mutedColorMapping} />,
    [],
  );
  const renderOption = useCallback<NonNullable<ComboboxProps["renderOption"]>>(
    ({ option, selected, active, onPress }) => (
      <ComboboxItem
        label={option.label}
        selected={selected}
        active={active}
        onPress={onPress}
        leadingSlot={leading}
        testID={`store-publish-branch-${option.id}`}
      />
    ),
    [leading],
  );
  return (
    <View style={styles.branchRow}>
      <View ref={anchorRef} collapsable={false} style={styles.branchAnchor}>
        <Pressable
          disabled={disabled}
          onPress={handleOpen}
          accessibilityRole="button"
          accessibilityLabel={t("storePublish.branch.chooseLabel")}
          testID="store-publish-branch-trigger"
          style={styles.branchTrigger}
        >
          <ThemedGitBranch size={ICON_SIZE.sm} uniProps={mutedColorMapping} />
          <Text style={styles.branchValue} numberOfLines={1}>
            {branch ?? t("storePublish.branch.choose")}
          </Text>
          <ThemedChevronDown size={ICON_SIZE.sm} uniProps={mutedColorMapping} />
        </Pressable>
        <Combobox
          options={options}
          value={branch ?? ""}
          onSelect={onSelectBranch}
          searchable
          placeholder={t("storePublish.branch.choose")}
          searchPlaceholder={t("storePublish.branch.searchPlaceholder")}
          emptyText={t("storePublish.branch.noMatch")}
          title={t("storePublish.branch.chooseLabel")}
          open={open}
          onOpenChange={setOpen}
          anchorRef={anchorRef}
          desktopPlacement="bottom-start"
          desktopMinWidth={280}
          renderOption={renderOption}
        />
      </View>
    </View>
  );
}

interface StatusVisual {
  variant: StatusBadgeVariant;
  label: string;
  icon: ReactNode;
}

function statusVisual(status: ReleasePrerequisite["status"], t: TFunction): StatusVisual {
  if (status === "satisfied") {
    return {
      variant: "success",
      label: t("storePublish.status.done"),
      icon: <ThemedCircleCheck size={ICON_SIZE.md} uniProps={successColorMapping} />,
    };
  }
  if (status === "manual") {
    return {
      variant: "warning",
      label: t("storePublish.status.manual"),
      icon: <ThemedCircleAlert size={ICON_SIZE.md} uniProps={warningColorMapping} />,
    };
  }
  return {
    variant: "warning",
    label: t("storePublish.status.todo"),
    icon: <ThemedCircleAlert size={ICON_SIZE.md} uniProps={warningColorMapping} />,
  };
}

/** External link that reports a failed open instead of failing silently. */
function ExternalLink({ label, url, testID }: { label: string; url: string; testID?: string }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const open = useCallback(() => {
    setFailed(false);
    void openExternalUrl(url).catch(() => setFailed(true));
  }, [url]);
  const handleHoverIn = useCallback(() => setHovered(true), []);
  const handleHoverOut = useCallback(() => setHovered(false), []);
  const textStyle = useMemo(() => [styles.linkText, hovered && styles.linkTextHovered], [hovered]);
  return (
    <View style={styles.linkItem}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={label}
        testID={testID}
        onPress={open}
        onHoverIn={handleHoverIn}
        onHoverOut={handleHoverOut}
        style={styles.link}
      >
        <ThemedExternalLinkIcon
          size={ICON_SIZE.sm}
          uniProps={hovered ? accentBrightColorMapping : accentColorMapping}
        />
        <Text style={textStyle}>{label}</Text>
      </Pressable>
      {failed ? (
        <Text selectable accessibilityRole="alert" style={styles.linkError}>
          {t("storePublish.link.openFailed", { url })}
        </Text>
      ) : null}
    </View>
  );
}

/** The guide's documentation links, grouped so Open docs and the topic links share a row. */
function GuideLinks({
  docUrl,
  docTestID,
  links,
}: {
  docUrl: string | null;
  docTestID?: string;
  links: readonly StoreGuideLink[];
}): ReactElement | null {
  const { t } = useTranslation();
  if (!docUrl && links.length === 0) return null;
  return (
    <View style={styles.linkRow}>
      {docUrl ? (
        <ExternalLink label={t("storePublish.link.openDocs")} url={docUrl} testID={docTestID} />
      ) : null}
      {links.map((link) => (
        <ExternalLink key={link.url} label={link.label} url={link.url} />
      ))}
    </View>
  );
}

/** Row-level icon action: the same hitbox and hover chrome as header controls. */
function usePrereqIconStyle() {
  const compact = useIsCompactFormFactor();
  return useCallback(
    ({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) =>
      iconButtonChromeStyle({
        size: "small",
        compact,
        state: { pressed, hovered: Boolean(hovered) },
      }),
    [compact],
  );
}

/** The row's own input: type or paste the value the step needs, then save it. */
function PrerequisiteEntry({
  value,
  onChange,
  validation,
  saving,
  message,
  placeholder,
  hint,
  accessibilityLabel,
  saveLabel,
  inputTestID,
  saveTestID,
  onSave,
}: {
  value: string;
  onChange: (value: string) => void;
  validation: string;
  saving: boolean;
  message: string;
  placeholder: string;
  hint?: string;
  accessibilityLabel: string;
  saveLabel: string;
  inputTestID: string;
  saveTestID: string;
  onSave: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const save = useCallback(() => onSave(value), [onSave, value]);
  const submit = useCallback(() => {
    if (value.trim().length > 0 && !saving && !validation) save();
  }, [save, saving, value, validation]);
  return (
    <View style={styles.prereqEntry}>
      <View style={styles.prereqEntryRow}>
        <FormTextInput
          initialValue={value}
          onChangeText={onChange}
          editable={!saving}
          onSubmitEditing={submit}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={placeholder}
          accessibilityLabel={accessibilityLabel}
          testID={inputTestID}
          style={styles.prereqInput}
        />
        <Button
          variant="secondary"
          size="sm"
          onPress={save}
          disabled={saving || value.trim().length === 0 || Boolean(validation)}
          testID={saveTestID}
        >
          {saving ? t("storePublish.entry.saving") : saveLabel}
        </Button>
      </View>
      {hint ? <Text style={styles.prereqHint}>{hint}</Text> : null}
      {validation ? (
        <Text accessibilityRole="alert" style={styles.linkError}>
          {localizePublishText(t, validation)}
        </Text>
      ) : null}
      {message ? (
        <Text style={styles.prereqHint} accessibilityLiveRegion="polite">
          {localizePublishText(t, message)}
        </Text>
      ) : null}
    </View>
  );
}

/** The row's ? affordance: what the step needs and how to fix it, on demand. */
function PrerequisiteHelp({ item }: { item: ReleasePrerequisite }): ReactElement {
  const { t } = useTranslation();
  const iconStyle = usePrereqIconStyle();
  const text = localizedPrerequisite(t, item);
  return (
    <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile>
      <TooltipTrigger
        accessibilityRole="button"
        accessibilityLabel={t("storePublish.prereq.helpLabel", { label: text.label })}
        testID={`store-publish-help-${item.id}`}
        style={iconStyle}
      >
        <ThemedCircleHelp size={ICON_SIZE.md} uniProps={mutedColorMapping} />
      </TooltipTrigger>
      <TooltipContent
        side="top"
        align="end"
        offset={8}
        testID={`store-publish-help-content-${item.id}`}
      >
        <View style={styles.helpBody}>
          <Text style={styles.helpDetail}>{text.detail}</Text>
          {text.fix ? <Text style={styles.helpFix}>{text.fix}</Text> : null}
        </View>
      </TooltipContent>
    </Tooltip>
  );
}

function GuidePage({
  topicId,
  item,
  installing,
  onInstall,
  onBack,
}: {
  topicId: StoreGuideTopicId;
  item: ReleasePrerequisite;
  installing: boolean;
  onInstall: (recipeId: StoreInstallRecipeId) => void;
  onBack: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const topic = localizedStoreGuideTopic(topicId, t);
  const text = localizedPrerequisite(t, item);
  const [showAll, setShowAll] = useState(false);
  const toggleDetail = useCallback(() => setShowAll((open) => !open), []);
  const [summary, ...detail] = topic.paragraphs;
  const install = useCallback(() => {
    if (item.install) onInstall(item.install.recipeId);
  }, [item.install, onInstall]);
  return (
    <ScrollView style={styles.scroller} testID="store-publish-guide">
      <View style={styles.body}>
        <Button
          variant="ghost"
          size="sm"
          leftIcon={ArrowLeft}
          onPress={onBack}
          testID="store-publish-guide-back"
          style={styles.guideBack}
        >
          {t("storePublish.prereq.back")}
        </Button>
        <View style={styles.artPanel}>
          <View style={styles.art} accessible={false} testID="store-publish-guide-art">
            <StorePublishGraphic topic={topic.id} />
          </View>
        </View>
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={styles.heading}>
            {topic.title}
          </Text>
          {/* One short line explains the step; the rest waits behind the disclosure. */}
          <Text style={styles.status} numberOfLines={showAll ? undefined : 2}>
            {summary}
          </Text>
          {showAll
            ? detail.map((paragraph) => (
                <Text key={paragraph} style={styles.status}>
                  {paragraph}
                </Text>
              ))
            : null}
          {detail.length > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              onPress={toggleDetail}
              testID="store-publish-guide-detail"
              style={styles.guideAction}
            >
              {t(showAll ? "storePublish.prereq.lessDetail" : "storePublish.prereq.moreDetail")}
            </Button>
          ) : null}
        </View>
        {item.status === "satisfied" ? (
          <GuideLinks
            docUrl={item.docUrl}
            docTestID={`store-publish-doc-${item.id}`}
            links={topic.links}
          />
        ) : (
          <View style={styles.needed}>
            <Text style={styles.neededTitle}>{t("storePublish.prereq.whatIsNeeded")}</Text>
            <Text style={styles.status}>{text.detail}</Text>
            {text.fix ? <Text style={styles.reason}>{text.fix}</Text> : null}
            {item.install ? (
              <Text selectable style={styles.command}>
                {item.install.command}
              </Text>
            ) : null}
            {item.install ? (
              <Button
                variant="default"
                size="sm"
                onPress={install}
                disabled={installing}
                testID={`store-publish-install-${item.id}`}
                style={styles.cardAction}
              >
                {installing ? t("storePublish.prereq.installing") : item.install.label}
              </Button>
            ) : null}
            <GuideLinks
              docUrl={item.docUrl}
              docTestID={`store-publish-doc-${item.id}`}
              links={topic.links}
            />
          </View>
        )}
      </View>
    </ScrollView>
  );
}

function PrerequisiteRow({
  identityDraft,
  credentialDraft,
  onIdentityChange,
  onCredentialChange,
  item,
  platform,
  first,
  installing,
  savingCredential,
  credentialMessage,
  savingIdentity,
  identityMessage,
  onInstall,
  onOpenGuide,
  onSaveCredential,
  onSaveIdentity,
}: {
  identityDraft: string;
  credentialDraft: string;
  onIdentityChange: (value: string) => void;
  onCredentialChange: (value: string) => void;
  item: ReleasePrerequisite;
  platform: StorePlatform;
  first: boolean;
  installing: boolean;
  savingCredential: boolean;
  credentialMessage: string;
  savingIdentity: boolean;
  identityMessage: string;
  onInstall: (recipeId: StoreInstallRecipeId) => void;
  onOpenGuide: (topicId: StoreGuideTopicId, item: ReleasePrerequisite) => void;
  onSaveCredential: (credential: string) => void;
  onSaveIdentity: (identifier: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const topic = guideTopicFor(item.id, platform);
  const visual = statusVisual(item.status, t);
  const text = localizedPrerequisite(t, item);
  const satisfied = item.status === "satisfied";
  const isAndroid = platform === "android";
  const installAction = item.install;
  const openGuide = useCallback(() => {
    if (topic) onOpenGuide(topic, item);
  }, [topic, item, onOpenGuide]);
  const install = useCallback(() => {
    if (installAction) onInstall(installAction.recipeId);
  }, [installAction, onInstall]);
  let entry: ReactElement | null = null;
  if (!satisfied && item.id === "app-identity") {
    entry = (
      <PrerequisiteEntry
        value={identityDraft}
        onChange={onIdentityChange}
        validation={identityError(platform, identityDraft)}
        saving={savingIdentity}
        message={identityMessage}
        placeholder={
          topic
            ? (storeGuideTopic(topic).field?.placeholder ?? "com.yourcompany.app")
            : "com.yourcompany.app"
        }
        accessibilityLabel={
          isAndroid ? t("storePublish.entry.androidIdLabel") : t("storePublish.entry.iosIdLabel")
        }
        saveLabel={t("storePublish.entry.saveAppId")}
        hint={t("storePublish.entry.appIdHint")}
        inputTestID="store-publish-identity-input"
        saveTestID="store-publish-identity-save"
        onSave={onSaveIdentity}
      />
    );
  } else if (!satisfied && item.id === "credentials") {
    entry = (
      <PrerequisiteEntry
        value={credentialDraft}
        onChange={onCredentialChange}
        validation={credentialError(platform, credentialDraft)}
        saving={savingCredential}
        message={credentialMessage}
        placeholder={t("storePublish.entry.credentialPlaceholder")}
        hint={t("storePublish.entry.credentialHint")}
        accessibilityLabel={t("storePublish.entry.credentialLabel")}
        saveLabel={t("storePublish.entry.saveKey")}
        inputTestID="store-publish-credential-input"
        saveTestID="store-publish-credential-save"
        onSave={onSaveCredential}
      />
    );
  }
  return (
    <View
      style={[styles.prereqRow, first ? null : styles.prereqRowBorder]}
      testID={`store-publish-prereq-${item.id}`}
    >
      <View style={styles.prereqHead}>
        <View style={styles.prereqGlyph}>{visual.icon}</View>
        <Text style={styles.prereqLabel}>{text.label}</Text>
        <View style={styles.prereqTrailing}>
          <StatusBadge variant={visual.variant} label={visual.label} />
          <PrerequisiteHelp item={item} />
        </View>
      </View>
      {!satisfied ? <Text style={styles.prereqHint}>{text.detail}</Text> : null}
      {!satisfied && text.fix ? (
        <Text style={styles.prereqNext}>{t("storePublish.prereq.next", { fix: text.fix })}</Text>
      ) : null}
      {topic ? (
        <Button
          variant="ghost"
          size="sm"
          onPress={openGuide}
          testID={`store-publish-guide-${item.id}`}
          style={styles.guideAction}
        >
          {t("storePublish.prereq.openGuide")}
        </Button>
      ) : null}
      {entry}
      {!satisfied && installAction ? (
        <View style={styles.prereqActions}>
          <Button
            variant="secondary"
            size="sm"
            onPress={install}
            disabled={installing}
            testID={`store-publish-install-${item.id}`}
          >
            {installing ? t("storePublish.prereq.installing") : installAction.label}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

type PublishFlow = ReturnType<typeof useStorePublish>;
interface GuideState {
  topicId: StoreGuideTopicId;
  item: ReleasePrerequisite;
}

function MobileContent({
  flow,
  busy,
  draft,
  outstanding,
  projectName,
  storeName,
  onOpenConsole,
  onClose,
  onOpenGuide,
}: {
  flow: PublishFlow;
  busy: boolean;
  draft: PublishFlow["drafts"][StorePlatform];
  outstanding: ReleasePrerequisite[];
  projectName: string;
  storeName: string;
  onOpenConsole: () => void;
  onClose?: () => void;
  onOpenGuide: (topicId: StoreGuideTopicId, item: ReleasePrerequisite) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (flow.phase === "running") {
    return (
      <View style={styles.phaseCard} accessibilityLiveRegion="polite">
        <ThemedLoadingSpinner size="large" uniProps={mutedColorMapping} />
        <Text accessibilityRole="header" style={styles.resultHeading}>
          {t("storePublish.running.title")}
        </Text>
        <Text style={styles.resultText}>
          {t("storePublish.running.body", { store: storeName })}
        </Text>
        <Text style={styles.resultText}>{t("storePublish.running.keepRunning")}</Text>
      </View>
    );
  }
  if (flow.phase === "done") {
    return (
      <ResultContent
        flow={flow}
        storeName={storeName}
        onOpenConsole={onOpenConsole}
        onClose={onClose}
      />
    );
  }
  if (flow.phase === "uncertain") {
    return (
      <>
        <Alert
          variant="warning"
          title={t("storePublish.uncertain.title")}
          description={localizePublishText(t, flow.message)}
        />
        <Button variant="default" onPress={onOpenConsole}>
          {t("storePublish.uncertain.checkStore")}
        </Button>
        <Button variant="outline" onPress={flow.check} testID="store-publish-resolve">
          {t("storePublish.uncertain.resolved")}
        </Button>
      </>
    );
  }
  if (flow.phase === "failed") {
    return (
      <>
        <Alert
          variant="error"
          title={t("storePublish.failed.title")}
          description={localizePublishText(t, flow.message)}
        />
        <Text style={styles.status}>{t("storePublish.failed.saved")}</Text>
        <Button
          variant="default"
          onPress={flow.check}
          disabled={!flow.connected}
          testID="store-publish-retry"
        >
          {t("storePublish.failed.retry")}
        </Button>
      </>
    );
  }
  const refreshing = flow.phase === "checking" && flow.plan !== null;
  if ((flow.phase === "checking" || flow.phase === "source") && !flow.plan) {
    return (
      <View
        style={styles.prereqList}
        accessibilityLiveRegion="polite"
        testID="store-publish-setup-loading"
      >
        {Array.from({ length: 5 }, (_, index) => (
          <View key={index} style={[styles.skeletonRow, index > 0 && styles.prereqRowBorder]}>
            <View style={styles.skeletonTitle} />
            <View style={styles.skeletonDetail} />
          </View>
        ))}
      </View>
    );
  }
  if ((flow.phase === "blocked" || refreshing) && flow.plan) {
    if (refreshing && flow.plan.status === "ready") {
      return (
        <ReadyContent flow={flow} busy={busy} projectName={projectName} storeName={storeName} />
      );
    }
    return (
      <BlockedContent
        flow={flow}
        busy={busy}
        draft={draft}
        outstanding={outstanding}
        onOpenGuide={onOpenGuide}
      />
    );
  }
  if (flow.phase === "ready" && flow.plan) {
    return <ReadyContent flow={flow} busy={busy} projectName={projectName} storeName={storeName} />;
  }
  return null;
}

function BlockedContent({
  flow,
  busy,
  draft,
  outstanding,
  onOpenGuide,
}: {
  flow: PublishFlow;
  busy: boolean;
  draft: PublishFlow["drafts"][StorePlatform];
  outstanding: ReleasePrerequisite[];
  onOpenGuide: (topicId: StoreGuideTopicId, item: ReleasePrerequisite) => void;
}): ReactElement {
  const { t } = useTranslation();
  const setIdentity = useCallback((value: string) => flow.setDraft("identity", value), [flow]);
  const setCredential = useCallback((value: string) => flow.setDraft("credential", value), [flow]);
  const showRequirements = outstanding.length > 0;
  let heading = showRequirements
    ? t("storePublish.setup.finish", { count: outstanding.length })
    : t("storePublish.setup.oneMore");
  let status = showRequirements
    ? t("storePublish.setup.completeOnce")
    : localizePublishText(t, flow.plan?.reason ?? "");
  if (flow.phase === "checking") {
    heading = t("storePublish.setup.updating");
    status = t("storePublish.setup.showingLast");
  }
  return (
    <>
      <View style={styles.intro} accessibilityLiveRegion="polite">
        <Text accessibilityRole="header" style={styles.heading}>
          {heading}
        </Text>
        <Text style={styles.status}>{status}</Text>
        {!showRequirements && flow.plan?.nextStep ? (
          <Text style={styles.reason}>{localizePublishText(t, flow.plan.nextStep)}</Text>
        ) : null}
      </View>
      {showRequirements ? (
        <PrerequisiteList
          flow={flow}
          busy={busy}
          draft={draft}
          outstanding={outstanding}
          onOpenGuide={onOpenGuide}
          onIdentityChange={setIdentity}
          onCredentialChange={setCredential}
        />
      ) : (
        <Button
          variant="outline"
          size="sm"
          disabled={busy || !flow.connected}
          onPress={flow.check}
          testID="store-publish-recheck"
          style={styles.guideAction}
        >
          {t("storePublish.setup.checkAgain")}
        </Button>
      )}
      {flow.operationMessage ? (
        <Text style={styles.status} accessibilityLiveRegion="polite">
          {localizePublishText(t, flow.operationMessage)}
        </Text>
      ) : null}
    </>
  );
}

function ResultContent({
  flow,
  storeName,
  onOpenConsole,
  onClose,
}: {
  flow: PublishFlow;
  storeName: string;
  onOpenConsole: () => void;
  onClose?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      <View style={styles.phaseCard} accessibilityLiveRegion="polite">
        <ThemedCircleCheck size={28} uniProps={successColorMapping} />
        <Text accessibilityRole="header" style={styles.resultHeading}>
          {t("storePublish.result.title")}
        </Text>
        <Text style={styles.resultText}>
          {flow.platform === "android"
            ? androidReleaseResult(flow.androidRelease, t)
            : t("storePublish.result.ios")}
        </Text>
      </View>
      <Button variant="default" onPress={onOpenConsole} testID="store-publish-console">
        {storeName === "Google Play"
          ? t("storePublish.store.openPlayConsole")
          : t("storePublish.store.openAppStoreConnect")}
      </Button>
      <Button variant="ghost" onPress={flow.check} testID="store-publish-update">
        {t("storePublish.result.another")}
      </Button>
      {onClose ? (
        <Button variant="ghost" onPress={onClose} testID="store-publish-done">
          {t("storePublish.result.done")}
        </Button>
      ) : null}
    </>
  );
}

function ReadyContent({
  flow,
  busy,
  projectName,
  storeName,
}: {
  flow: PublishFlow;
  busy: boolean;
  projectName: string;
  storeName: string;
}): ReactElement {
  const { t } = useTranslation();
  const refreshing = flow.phase === "checking";
  if (flow.reviewOpen && !refreshing)
    return <ReleaseReview flow={flow} projectName={projectName} busy={busy} />;
  const versionBump = flow.plan?.steps.some((step) => step.title.toLowerCase().includes("bump"));
  const readyHeading = flow.published
    ? t("storePublish.ready.titleUpdate")
    : t("storePublish.ready.title");
  return (
    <>
      <View style={styles.intro} accessibilityLiveRegion="polite">
        <Text accessibilityRole="header" style={styles.heading}>
          {refreshing ? t("storePublish.setup.updating") : readyHeading}
        </Text>
        <Text style={styles.status}>
          {refreshing ? t("storePublish.setup.showingLast") : t("storePublish.ready.settings")}
        </Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.stepTitle}>{projectName}</Text>
        <Text style={styles.status}>
          {storeName} ·{" "}
          {flow.platform === "android"
            ? t("storePublish.ready.chooseTrack")
            : t("storePublish.ready.storeProcessing")}
        </Text>
        <Text style={styles.status}>
          {flow.sourceChoice === "branch"
            ? t("storePublish.ready.fromBranch", { branch: flow.branch })
            : t("storePublish.ready.fromWorkspace")}
        </Text>
        {versionBump ? (
          <Text style={styles.status}>{t("storePublish.ready.versionBump")}</Text>
        ) : null}
      </View>
      <Text style={styles.status}>
        {flow.platform === "android"
          ? t("storePublish.ready.androidNext")
          : t("storePublish.ready.iosNext")}
      </Text>
    </>
  );
}

function PrerequisiteList({
  flow,
  busy,
  draft,
  outstanding,
  onOpenGuide,
  onIdentityChange,
  onCredentialChange,
}: {
  flow: PublishFlow;
  busy: boolean;
  draft: PublishFlow["drafts"][StorePlatform];
  outstanding: ReleasePrerequisite[];
  onOpenGuide: (topicId: StoreGuideTopicId, item: ReleasePrerequisite) => void;
  onIdentityChange: (value: string) => void;
  onCredentialChange: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const checkLabel =
    flow.phase === "checking"
      ? t("storePublish.setup.updating")
      : t("storePublish.setup.checkAgain");
  return (
    <View style={styles.section}>
      <View style={styles.checklistHeader}>
        <Text style={styles.sectionLabel}>{t("storePublish.setup.checklist")}</Text>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy || flow.phase === "checking" || !flow.connected}
          onPress={flow.check}
          testID="store-publish-recheck"
        >
          {busy ? t("storePublish.setup.saving") : checkLabel}
        </Button>
      </View>
      {flow.projectCodeConsent?.status === "required" ||
      flow.projectCodeConsent?.status === "stale" ? (
        <View style={styles.section}>
          <Alert
            variant="warning"
            title={t("storePublish.consent.title")}
            description={t("storePublish.consent.body")}
          />
          <Button
            variant="default"
            size="sm"
            disabled={busy || flow.operation === "consent"}
            onPress={flow.approveProjectCode}
            testID="store-publish-consent"
          >
            {t("storePublish.consent.action")}
          </Button>
          {flow.operationMessage ? (
            <Text style={styles.status}>{localizePublishText(t, flow.operationMessage)}</Text>
          ) : null}
        </View>
      ) : null}
      <View style={styles.prereqList}>
        {outstanding.map((item, index) => (
          <PrerequisiteRow
            key={flow.platform + item.id}
            item={item}
            platform={flow.platform}
            first={index === 0}
            installing={busy}
            savingCredential={busy}
            savingIdentity={busy}
            credentialMessage=""
            identityMessage=""
            identityDraft={draft.identity}
            credentialDraft={draft.credential}
            onIdentityChange={onIdentityChange}
            onCredentialChange={onCredentialChange}
            onInstall={flow.install}
            onOpenGuide={onOpenGuide}
            onSaveCredential={flow.saveCredential}
            onSaveIdentity={flow.saveIdentity}
          />
        ))}
      </View>
    </View>
  );
}

function BuildSource({ flow, immutable }: { flow: PublishFlow; immutable: boolean }): ReactElement {
  const { t } = useTranslation();
  const setTree = useCallback(() => flow.setSourceChoice("current-tree"), [flow]);
  const setBranch = useCallback(() => flow.setSourceChoice("branch"), [flow]);
  const sourceRefs = useRef<Record<string, { focus?: () => void } | null>>({});
  const setTreeRef = useCallback((node: { focus?: () => void } | null) => {
    sourceRefs.current["current-tree"] = node;
  }, []);
  const setBranchRef = useCallback((node: { focus?: () => void } | null) => {
    sourceRefs.current.branch = node;
  }, []);
  const sourceKeyDown = useMemo(
    () =>
      radioKeyHandler({
        keys: ["current-tree", "branch"],
        selectedKey: flow.sourceChoice,
        onSelect: (key) => (key === "current-tree" ? setTree() : setBranch()),
        focus: (key) => sourceRefs.current[key]?.focus?.(),
      }),
    [flow.sourceChoice, setTree, setBranch],
  );
  if (flow.sourceLock === "current-tree")
    return (
      <View style={styles.section} testID="store-publish-source-locked">
        <Text style={styles.sectionLabel}>{t("storePublish.source.label")}</Text>
        <Text style={styles.optionHint}>{t("storePublish.source.locked")}</Text>
      </View>
    );
  return (
    <View
      style={styles.section}
      accessibilityRole="radiogroup"
      accessibilityLabel={t("storePublish.source.label")}
    >
      <Text style={styles.sectionLabel}>{t("storePublish.source.label")}</Text>
      <Text style={styles.optionHint}>{t("storePublish.source.saved")}</Text>
      <SourceOption
        icon="tree"
        title={t("storePublish.source.currentTitle")}
        hint={t("storePublish.source.currentHint")}
        selected={flow.sourceChoice === "current-tree"}
        onPress={setTree}
        onKeyDown={sourceKeyDown}
        tabIndex={radioTabIndex(flow.sourceChoice, "current-tree")}
        focusRef={setTreeRef}
        testID="store-publish-source-current"
        disabled={immutable}
      />
      <SourceOption
        icon="branch"
        title={t("storePublish.source.branchTitle")}
        hint={t("storePublish.source.branchHint")}
        selected={flow.sourceChoice === "branch"}
        onPress={setBranch}
        onKeyDown={sourceKeyDown}
        tabIndex={radioTabIndex(flow.sourceChoice, "branch")}
        focusRef={setBranchRef}
        testID="store-publish-source-branch"
        disabled={immutable}
      />
      {flow.sourceChoice === "branch" ? (
        <BranchPicker
          branch={flow.branch}
          branches={flow.plan?.source.branches ?? []}
          loading={flow.phase === "checking"}
          error=""
          onSelectBranch={flow.setBranch}
          disabled={immutable}
        />
      ) : null}
    </View>
  );
}

const LocalPublishPanel = lazy(() =>
  import("@/features/store-publishing/local-publish").then((module) => ({
    default: module.LocalPublishPanel,
  })),
);

function publishSetupReason(flow: PublishFlow, outstanding: ReleasePrerequisite[], t: TFunction) {
  if (!flow.connected) return t("storePublish.setup.reconnect");
  if (flow.phase === "checking" || flow.phase === "source")
    return flow.plan ? t("storePublish.setup.updating") : t("storePublish.setup.checking");
  if (outstanding.length > 0) {
    return t("storePublish.setup.remaining", { count: outstanding.length });
  }
  if (flow.phase === "blocked") {
    return flow.plan?.reason
      ? localizePublishText(t, flow.plan.reason)
      : t("storePublish.setup.incomplete");
  }
  return null;
}

function publishProgress(flow: PublishFlow) {
  let current = flow.phase === "ready" ? 2 : 1;
  if (flow.reviewOpen || flow.phase === "running" || flow.phase === "done") current = 3;
  const terminal = flow.phase === "running" || flow.phase === "done" || flow.phase === "uncertain";
  const showSetupFooter =
    flow.target === "mobile" && !terminal && !flow.reviewOpen && flow.phase !== "failed";
  return { current, terminal, showSetupFooter };
}

function PublishSetupFooter({
  reason,
  busy,
  onReview,
}: {
  reason: string | null;
  busy: boolean;
  onReview: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.setupFooter}>
      {reason ? (
        <Text
          style={[styles.prereqHint, styles.setupFooterReason]}
          accessibilityLiveRegion="polite"
        >
          {reason}
        </Text>
      ) : null}
      <Button
        variant="default"
        onPress={onReview}
        disabled={Boolean(reason) || busy}
        testID="store-publish-review"
      >
        {t("storePublish.setup.continueToReview")}
      </Button>
    </View>
  );
}

function PublishSheetContent({
  toolsModel,
  serverId,
  cwd,
  visible,
  flow: originalFlow,
  workspaceId,
  localSupported,
  localOnly,
  localModel,
  toolsSupported,
  desktopOptionsSupported,
  webSupported,
  storeSupported,
  presentation,
  onClose,
}: {
  toolsModel: ReleaseToolsModel;
  serverId: string;
  cwd: string;
  visible: boolean;
  flow: PublishFlow;
  workspaceId?: string;
  localSupported: boolean;
  localOnly: boolean;
  localModel: LocalPublishModel;
  toolsSupported: boolean;
  desktopOptionsSupported: boolean;
  webSupported: boolean;
  storeSupported: boolean;
  presentation: PublishPresentation;
  onClose?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const flow = useMemo(
    () => (localOnly ? { ...originalFlow, target: "local" as const } : originalFlow),
    [localOnly, originalFlow],
  );
  const [toolsOpen, setToolsOpen] = useState(false);
  const [panelBusy, setPanelBusy] = useState(false);
  const [visited, setVisited] = useState({
    desktop: false,
    custom: false,
    web: false,
  });
  const [linkError, setLinkError] = useState(false);
  const [guide, setGuide] = useState<GuideState | null>(null);
  const busy = flow.phase === "running" || flow.operation !== null || panelBusy;
  const immutable = busy || flow.phase === "uncertain";
  const prerequisites = flow.plan?.prerequisites ?? [];
  const outstanding = prerequisites
    .filter((item) => item.status !== "satisfied")
    .sort((left, right) => Number(right.id === "fastlane") - Number(left.id === "fastlane"));
  const draft = flow.drafts[flow.platform];
  const storeName = flow.platform === "android" ? "Google Play" : "App Store Connect";
  const consoleUrl =
    flow.platform === "android"
      ? "https://play.google.com/console"
      : "https://appstoreconnect.apple.com";
  const openConsole = useCallback(() => {
    setLinkError(false);
    void openExternalUrl(consoleUrl).catch(() => setLinkError(true));
  }, [consoleUrl]);
  const selectTarget = useCallback(
    (target: PublishTarget) => {
      if (immutable) return;
      if (target !== "mobile") setVisited((value) => ({ ...value, [target]: true }));
      flow.setTarget(target);
    },
    [flow, immutable],
  );
  const openGuide = useCallback(
    (topicId: StoreGuideTopicId, item: ReleasePrerequisite) => setGuide({ topicId, item }),
    [],
  );
  const handleAndroid = useCallback(() => flow.setPlatform("android"), [flow]);
  const handleIos = useCallback(() => flow.setPlatform("ios"), [flow]);
  const handleTools = useCallback(() => setToolsOpen(true), []);
  const handleToolsBack = useCallback(() => setToolsOpen(false), []);
  const handleGuideBack = useCallback(() => setGuide(null), []);
  const hosts = useHosts();
  const projectName =
    cwd
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .pop() || t("storePublish.header.fallbackProject");
  const hostLabel = useMemo(() => {
    const host = hosts.find((candidate) => candidate.serverId === serverId);
    return host ? hostDisplayName(host) : null;
  }, [hosts, serverId]);
  // Name the project and computer in the header so the sheet is scoped before any task.
  const header = useMemo(
    () => ({
      title: t("storePublish.title"),
      subtitle: (
        <Text style={styles.headerSubtitle}>
          {hostLabel ? `${projectName} · ${hostLabel}` : projectName}
        </Text>
      ),
      leading: <ThemedRocket size={18} uniProps={mutedColorMapping} />,
    }),
    [hostLabel, projectName, t],
  );
  const { current, terminal, showSetupFooter } = publishProgress(flow);
  const setupReason = publishSetupReason(flow, outstanding, t);
  const setupFooter = useMemo(
    () =>
      showSetupFooter && !guide && !toolsOpen ? (
        <PublishSetupFooter reason={setupReason} busy={busy} onReview={flow.review} />
      ) : undefined,
    [showSetupFooter, guide, toolsOpen, setupReason, busy, flow.review],
  );
  let page: ReactNode = (
    <PublishSheetBody
      flow={flow}
      webVisible={visible && !toolsOpen && !guide && flow.target === "web"}
      webPrefetch={
        visible && !toolsOpen && !guide && flow.target !== "web" && flow.target !== "local"
      }
      serverId={serverId}
      cwd={cwd}
      busy={busy}
      immutable={immutable}
      terminal={terminal}
      current={current}
      draft={draft}
      outstanding={outstanding}
      projectName={projectName}
      storeName={storeName}
      consoleUrl={consoleUrl}
      toolsSupported={toolsSupported}
      desktopOptionsSupported={desktopOptionsSupported}
      webSupported={webSupported}
      storeSupported={storeSupported}
      localSupported={localSupported}
      visited={visited}
      panelBusy={panelBusy}
      linkError={linkError}
      onClose={onClose}
      onSelectTarget={selectTarget}
      onAndroid={handleAndroid}
      onIos={handleIos}
      onOpenConsole={openConsole}
      onOpenGuide={openGuide}
      onTools={handleTools}
      onPanelBusy={setPanelBusy}
    />
  );
  page = (
    <PublishDestinationViews
      serverId={serverId}
      workspaceId={workspaceId}
      hostLabel={hostLabel}
      projectName={projectName}
      selected={flow.target}
      localSupported={localSupported}
      localOnly={localOnly}
      localModel={localModel}
      visible={visible}
      webSupported={webSupported}
      storeSupported={storeSupported}
      selectTarget={selectTarget}
      onClose={onClose}
    >
      {page}
    </PublishDestinationViews>
  );
  if (guide)
    page = (
      <GuidePage
        topicId={guide.topicId}
        item={guide.item}
        installing={busy}
        onInstall={flow.install}
        onBack={handleGuideBack}
      />
    );
  else if (toolsOpen)
    page = (
      <ReleaseToolsPage
        model={toolsModel}
        visible={visible}
        serverId={serverId}
        cwd={cwd}
        platform={flow.platform}
        onBack={handleToolsBack}
      />
    );
  return (
    <PublishFrame
      presentation={presentation}
      visible={visible}
      onClose={onClose}
      header={header}
      footer={setupFooter}
    >
      <SetupAssistantRow
        serverId={serverId}
        workspaceId={workspaceId}
        onOpened={onClose}
        view={{ guide, toolsOpen, reviewOpen: flow.reviewOpen, target: flow.target }}
      />
      {page}
    </PublishFrame>
  );
}

/** The same pages in a dialog (sheet) or inline (the Explorer tab, which has no close action). */
function PublishFrame({
  presentation,
  visible,
  onClose,
  header,
  footer,
  children,
}: {
  presentation: PublishPresentation;
  visible: boolean;
  onClose?: () => void;
  header: { title: string; subtitle: ReactNode; leading: ReactNode };
  footer: ReactNode;
  children: ReactNode;
}): ReactElement {
  if (presentation === "panel") {
    return (
      <View style={styles.panelFrame} testID="store-publish-panel">
        <View style={styles.panelHeader}>
          <View style={styles.headerGlyph}>
            <ThemedRocket size={14} uniProps={onAccentColorMapping} />
          </View>
          {header.subtitle}
        </View>
        <View style={styles.panelBody}>{children}</View>
        {footer ? <View style={styles.panelFooter}>{footer}</View> : null}
      </View>
    );
  }
  return (
    <AdaptiveModalSheet
      webOverlay
      visible={visible}
      onClose={onClose ?? noop}
      header={header}
      desktopMaxWidth={720}
      desktopHeight="85%"
      scrollable={false}
      snapPoints={SHEET_SNAP_POINTS}
      footer={footer}
      testID="store-publish-sheet"
    >
      {children}
    </AdaptiveModalSheet>
  );
}

function PublishDestinationViews({
  serverId,
  workspaceId,
  hostLabel,
  projectName,
  selected,
  localSupported,
  localOnly,
  localModel,
  visible,
  webSupported,
  storeSupported,
  selectTarget,
  onClose,
  children,
}: {
  serverId: string;
  workspaceId?: string;
  hostLabel: string | null;
  projectName: string;
  selected: PublishTarget;
  localSupported: boolean;
  localOnly: boolean;
  localModel: LocalPublishModel;
  visible: boolean;
  webSupported: boolean;
  storeSupported: boolean;
  selectTarget(target: PublishTarget): void;
  onClose?(): void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const localFallback = useMemo(
    () => <Text style={styles.prereqHint}>{t("storePublish.loadingLocal")}</Text>,
    [t],
  );
  return (
    <View style={styles.fill}>
      <View style={selected === "local" ? styles.hidden : styles.fill}>{children}</View>
      {localSupported && workspaceId ? (
        <View style={selected !== "local" ? styles.hidden : styles.fill}>
          {!localOnly ? (
            <View style={styles.body}>
              <StoreTargetControl
                value="local"
                onChange={selectTarget}
                showLocal
                showWeb={webSupported}
                showStore={storeSupported}
              />
            </View>
          ) : null}
          <Suspense fallback={localFallback}>
            <LocalPublishPanel
              key={JSON.stringify([serverId, workspaceId])}
              serverId={serverId}
              workspaceId={workspaceId}
              workspaceKey={buildWorkspaceTabPersistenceKey({ serverId, workspaceId })}
              hostLabel={hostLabel ?? t("storePublish.header.fallbackComputer")}
              projectName={projectName}
              active={visible && selected === "local"}
              providedModel={localModel}
              onOpened={onClose}
            />
          </Suspense>
        </View>
      ) : null}
    </View>
  );
}

function shouldShowBuildSource(
  flow: PublishFlow,
  terminal: boolean,
  plan: PublishFlow["plan"] = flow.plan,
): boolean {
  return (
    !terminal &&
    !flow.reviewOpen &&
    (flow.sourceLock === "current-tree" || canChoosePublishBranch(plan?.source))
  );
}

function TargetPanels({
  flow,
  visited,
  serverId,
  cwd,
  webSupported,
  desktopOptionsSupported,
  onPanelBusy,
  webVisible,
  webPrefetch,
}: {
  flow: PublishFlow;
  visited: { desktop: boolean; custom: boolean; web: boolean };
  serverId: string;
  cwd: string;
  webSupported: boolean;
  desktopOptionsSupported: boolean;
  onPanelBusy: (busy: boolean) => void;
  webVisible: boolean;
  webPrefetch: boolean;
}): ReactElement | null {
  const showDesktop = visited.desktop || flow.target === "desktop";
  // The web provider inspection runs on the computer, so start it as soon as the
  // sheet opens instead of when the destination is first selected.
  const showWeb = webSupported && (webPrefetch || visited.web || flow.target === "web");
  const showCustom = visited.custom || flow.target === "custom";
  if (!showDesktop && !showWeb && !showCustom) return null;
  return (
    <>
      {showDesktop ? (
        <View style={flow.target !== "desktop" ? styles.hidden : undefined}>
          <DesktopReleasePanel
            serverId={serverId}
            cwd={cwd}
            onBusyChange={onPanelBusy}
            optionsSupported={desktopOptionsSupported}
          />
        </View>
      ) : null}
      {showWeb ? (
        <View style={flow.target !== "web" ? styles.hidden : undefined}>
          <WebReleasePanel
            serverId={serverId}
            cwd={cwd}
            visible={webVisible}
            prefetch={webPrefetch}
            onBusyChange={onPanelBusy}
          />
        </View>
      ) : null}
      {showCustom ? (
        <View style={flow.target !== "custom" ? styles.hidden : undefined}>
          <CustomScriptPanel serverId={serverId} cwd={cwd} onBusyChange={onPanelBusy} />
        </View>
      ) : null}
    </>
  );
}

function PublishSheetBody({
  flow,
  serverId,
  cwd,
  busy,
  immutable,
  terminal,
  current,
  draft,
  outstanding,
  projectName,
  storeName,
  consoleUrl,
  toolsSupported,
  desktopOptionsSupported,
  webSupported,
  storeSupported,
  localSupported,
  visited,
  panelBusy,
  linkError,
  onClose,
  onSelectTarget,
  onAndroid,
  onIos,
  onOpenConsole,
  onOpenGuide,
  onTools,
  onPanelBusy,
  webVisible,
  webPrefetch,
}: {
  flow: PublishFlow;
  serverId: string;
  cwd: string;
  busy: boolean;
  immutable: boolean;
  terminal: boolean;
  current: number;
  draft: PublishFlow["drafts"][StorePlatform];
  outstanding: ReleasePrerequisite[];
  projectName: string;
  storeName: string;
  consoleUrl: string;
  toolsSupported: boolean;
  desktopOptionsSupported: boolean;
  webSupported: boolean;
  storeSupported: boolean;
  localSupported: boolean;
  visited: { desktop: boolean; custom: boolean; web: boolean };
  panelBusy: boolean;
  linkError: boolean;
  onClose?: () => void;
  onSelectTarget: (target: PublishTarget) => void;
  onAndroid: () => void;
  onIos: () => void;
  onOpenConsole: () => void;
  onOpenGuide: (topicId: StoreGuideTopicId, item: ReleasePrerequisite) => void;
  onTools: () => void;
  onPanelBusy: (busy: boolean) => void;
  webVisible: boolean;
  webPrefetch: boolean;
}): ReactElement {
  const { t } = useTranslation();
  // A source-choice change re-inspects and clears the model plan. Keep the last plan for the
  // source controls so the radio group is not unmounted mid-keyboard-interaction (which would drop
  // focus to <body>); the checking status still replaces the phase content above them.
  const lastPlanRef = useRef(flow.plan);
  if (flow.plan) lastPlanRef.current = flow.plan;
  const sourcePlan = flow.plan ?? lastPlanRef.current;
  const platformRefs = useRef<Record<string, { focus?: () => void } | null>>({});
  const setAndroidRef = useCallback((node: { focus?: () => void } | null) => {
    platformRefs.current.android = node;
  }, []);
  const setIosRef = useCallback((node: { focus?: () => void } | null) => {
    platformRefs.current.ios = node;
  }, []);
  const platformKeyDown = useMemo(
    () =>
      radioKeyHandler({
        keys: ["android", "ios"],
        selectedKey: flow.platform,
        onSelect: (key) => (key === "android" ? onAndroid() : onIos()),
        focus: (key) => platformRefs.current[key]?.focus?.(),
      }),
    [flow.platform, onAndroid, onIos],
  );
  return (
    <ScrollView style={styles.scroller}>
      <View style={styles.body}>
        {!flow.connected ? (
          <Alert
            variant="warning"
            title={t("storePublish.disconnected.title")}
            description={t("storePublish.disconnected.description")}
          />
        ) : null}
        {!terminal && !panelBusy && !flow.reviewOpen ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>{t("storePublish.destination.heading")}</Text>
            <StoreTargetControl
              value={flow.target}
              onChange={onSelectTarget}
              disabled={immutable}
              showWeb={webSupported}
              showStore={storeSupported}
              showLocal={localSupported}
            />
            {flow.target === "mobile" ? (
              <View
                style={styles.storeGrid}
                accessibilityRole="radiogroup"
                accessibilityLabel={t("storePublish.store.group")}
              >
                <StoreCard
                  platform="android"
                  name="Google Play"
                  tagline={t("storePublish.store.androidTagline")}
                  selected={flow.platform === "android"}
                  onPress={onAndroid}
                  onKeyDown={platformKeyDown}
                  tabIndex={radioTabIndex(flow.platform, "android")}
                  focusRef={setAndroidRef}
                  disabled={immutable}
                  testID="store-publish-platform-android"
                />
                <StoreCard
                  platform="ios"
                  name="App Store"
                  tagline={t("storePublish.store.iosTagline")}
                  selected={flow.platform === "ios"}
                  onPress={onIos}
                  onKeyDown={platformKeyDown}
                  tabIndex={radioTabIndex(flow.platform, "ios")}
                  focusRef={setIosRef}
                  disabled={immutable}
                  testID="store-publish-platform-ios"
                />
              </View>
            ) : null}
          </View>
        ) : null}
        {flow.target === "mobile" ? (
          <>
            <StepIndicator current={terminal ? STEP_RELEASE : current} />
            {shouldShowBuildSource(flow, terminal, sourcePlan) ? (
              <BuildSource flow={flow} immutable={immutable} />
            ) : null}
            <MobileContent
              flow={flow}
              busy={busy}
              draft={draft}
              outstanding={outstanding}
              projectName={projectName}
              storeName={storeName}
              onOpenConsole={onOpenConsole}
              onClose={onClose}
              onOpenGuide={onOpenGuide}
            />
            {!terminal && toolsSupported ? (
              <ReleaseToolsRow onPress={onTools} disabled={immutable} />
            ) : null}
          </>
        ) : null}
        <TargetPanels
          flow={flow}
          webVisible={webVisible}
          webPrefetch={webPrefetch}
          visited={visited}
          serverId={serverId}
          cwd={cwd}
          webSupported={webSupported}
          desktopOptionsSupported={desktopOptionsSupported}
          onPanelBusy={onPanelBusy}
        />
        {linkError ? (
          <Text accessibilityRole="alert" style={styles.linkError}>
            {t("storePublish.link.storeOpenFailed", { url: consoleUrl })}
          </Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

export function StorePublishSheet(props: {
  serverId: string;
  cwd: string;
  workspaceId?: string;
  localOnly?: boolean;
  sourceLock?: "current-tree";
  onClose: () => void;
  visible?: boolean;
}): ReactElement {
  return (
    <StorePublishSheetOwner
      key={JSON.stringify([props.serverId, props.cwd, props.workspaceId, props.sourceLock])}
      {...props}
    />
  );
}

function StorePublishSheetOwner({
  serverId,
  cwd,
  workspaceId,
  localOnly = false,
  sourceLock,
  presentation = "sheet",
  onClose,
  visible = true,
}: {
  serverId: string;
  cwd: string;
  workspaceId?: string;
  localOnly?: boolean;
  sourceLock?: "current-tree";
  presentation?: PublishPresentation;
  onClose?: () => void;
  visible?: boolean;
}): ReactElement | null {
  const [localModel] = useState(() => createLocalPublishModel(workspaceId ?? ""));
  const canPublish = useSessionStore((state) => {
    const info = state.sessions[serverId]?.serverInfo;
    return hasPublishPermission(info);
  });
  const storeSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.storePublish === true,
  );
  const webSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.storePublishWeb === true,
  );
  const localSupported = useSessionStore((state) => {
    const info = state.sessions[serverId]?.serverInfo;
    return !!workspaceId && info?.features?.localPublish === true && hasPublishPermission(info);
  });
  const flow = useStorePublish({
    serverId,
    cwd,
    visible,
    enabled: canPublish && !localOnly && (storeSupported || webSupported),
    forceTarget: !storeSupported && webSupported ? "web" : undefined,
    sourceLock,
  });
  useEffect(() => {
    if (localOnly || flow.target === "local") return;
    if (!storeSupported && !webSupported && localSupported) flow.setTarget("local");
    else if (!storeSupported && webSupported && flow.target !== "web") flow.setTarget("web");
    else if (storeSupported && !webSupported && flow.target === "web") flow.setTarget("mobile");
  }, [flow, storeSupported, webSupported, localSupported, localOnly]);
  const toolsSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.storePublishActions === true,
  );
  const desktopOptionsSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.storePublishDesktopOptions === true,
  );
  const { model: toolsModel } = useReleaseToolsModel(
    serverId,
    cwd,
    undefined,
    canPublish && toolsSupported,
  );
  if (!canPublish) return null;
  return (
    <PublishSheetContent
      toolsModel={toolsModel}
      serverId={serverId}
      cwd={cwd}
      visible={visible}
      flow={flow}
      workspaceId={workspaceId}
      localSupported={localSupported}
      localOnly={localOnly}
      localModel={localModel}
      toolsSupported={toolsSupported}
      desktopOptionsSupported={desktopOptionsSupported}
      webSupported={webSupported}
      storeSupported={storeSupported}
      presentation={presentation}
      onClose={onClose}
    />
  );
}

/**
 * Publish as an Explorer tab: the same review-first flow, authority checks and drafts as the
 * sheet, shown inline. `active` is the tab's visibility; a hidden tab keeps its drafts and only
 * prefetches static setup.
 */
export function StorePublishPanel(props: {
  serverId: string;
  cwd: string;
  workspaceId?: string;
  active: boolean;
}): ReactElement {
  return (
    <StorePublishSheetOwner
      key={JSON.stringify([props.serverId, props.cwd, props.workspaceId])}
      serverId={props.serverId}
      cwd={props.cwd}
      workspaceId={props.workspaceId}
      presentation="panel"
      visible={props.active}
    />
  );
}

function PublishExplorerPane(): ReactElement | null {
  const { t } = useTranslation();
  const {
    workspace: { serverId, workspaceId },
  } = usePaneContext();
  const { isWorkspaceFocused } = usePaneFocus();
  const retainedActive = useRetainedPanelActive();
  const cwd = useWorkspaceDirectory(serverId, workspaceId) ?? "";
  const canPublish = useStorePublishAvailability({ serverId, workspaceId });
  if (!cwd) {
    return (
      <View style={styles.panelHeader}>
        <Text style={styles.status}>{t("panels.file.directoryMissing")}</Text>
      </View>
    );
  }
  if (!canPublish) {
    return (
      <View style={styles.panelHeader} testID="store-publish-unavailable">
        <Text style={styles.status}>{t("storePublish.unavailable")}</Text>
      </View>
    );
  }
  return (
    <StorePublishPanel
      serverId={serverId}
      cwd={cwd}
      workspaceId={workspaceId}
      active={retainedActive && isWorkspaceFocused}
    />
  );
}

export const storePublishPanelRegistration = definePanel("publish", {
  component: PublishExplorerPane,
  presentation: {
    label: (t) => t("workspace.header.actions.publish"),
    subtitle: (t) => t("storePublish.title"),
    tooltip: (t) => t("workspace.header.actions.publish"),
    icon: Rocket,
  },
});

export function StorePublishButton(props: { serverId: string; cwd: string }): ReactElement | null {
  const { t } = useTranslation();
  const publish = useStorePublishSheet(props);
  if (!publish.available) return null;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("storePublish.trigger.label")}
        testID="store-publish-button"
        onPress={publish.openSheet}
        style={styles.trigger}
      >
        <ThemedRocket size={14} uniProps={onAccentColorMapping} />
        <Text style={styles.triggerText}>{t("storePublish.trigger.text")}</Text>
      </Pressable>
      {publish.sheet}
    </>
  );
}

/**
 * Publish availability and its sheet, without the trigger. The header's Publish & deploy menu owns
 * the row and renders the sheet outside the menu surface; the owner and its flow are unchanged.
 */
export function useStorePublishSheet({
  serverId,
  cwd,
  workspaceId,
  localOnly = false,
}: {
  serverId: string;
  cwd: string;
  workspaceId?: string;
  localOnly?: boolean;
}): {
  available: boolean;
  openSheet: () => void;
  sheet: ReactElement;
} {
  const [open, setOpen] = useState(false);
  const openSheet = useCallback(() => setOpen(true), []);
  const closeSheet = useCallback(() => setOpen(false), []);
  const supported = useStorePublishAvailability({ serverId, workspaceId, localOnly });
  // A different project/host is a different sheet: close rather than leave a stale dialog open.
  useEffect(() => setOpen(false), [serverId, cwd, workspaceId, supported]);
  return {
    available: supported,
    openSheet,
    sheet: (
      <StorePublishSheet
        serverId={serverId}
        cwd={cwd}
        workspaceId={workspaceId}
        localOnly={localOnly}
        visible={open}
        onClose={closeSheet}
      />
    ),
  };
}

export function StorePublishMenuItem({
  label,
  onSelect,
}: {
  label: string;
  onSelect: () => void;
}): ReactElement {
  const leading = useMemo(() => <ThemedRocket size={16} uniProps={mutedColorMapping} />, []);
  return (
    <DropdownMenuItem testID="workspace-header-publish" leading={leading} onSelect={onSelect}>
      {label}
    </DropdownMenuItem>
  );
}

const styles = StyleSheet.create((theme) => ({
  fill: { flex: 1 },
  panelFrame: { flex: 1, minHeight: 0 },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.surface2,
  },
  panelBody: { flex: 1, minHeight: 0 },
  panelFooter: {
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.surface2,
  },
  hidden: { display: "none" },
  scroller: { flex: 1, minHeight: 0 },
  body: {
    gap: theme.spacing[4],
    padding: theme.spacing[4],
  },
  headerGlyph: {
    width: 26,
    height: 26,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  stepper: {
    flexDirection: "row",
  },
  stepItem: {
    flex: 1,
    alignItems: "center",
    gap: theme.spacing[1],
  },
  stepRail: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
  },
  stepConnector: {
    flex: 1,
    height: 2,
    backgroundColor: theme.colors.surface3,
  },
  stepConnectorHidden: {
    backgroundColor: "transparent",
  },
  stepConnectorDone: {
    backgroundColor: theme.colors.accent,
  },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface1,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDotActive: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accent,
  },
  stepDotDone: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accent,
  },
  stepNumber: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  stepNumberActive: {
    color: theme.colors.accentForeground,
  },
  stepLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  stepLabelActive: {
    color: theme.colors.foreground,
  },
  intro: {
    gap: theme.spacing[2],
  },
  heading: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  headerSubtitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  section: {
    gap: theme.spacing[2],
  },
  sectionLabel: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foregroundMuted,
  },
  status: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foregroundMuted,
    lineHeight: theme.fontSize.base * 1.5,
  },
  reason: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flexWrap: "wrap",
  },
  storeGrid: {
    flexDirection: "row",
    gap: theme.spacing[2],
  },
  storeCard: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  storeCardCompact: {
    padding: theme.spacing[2],
    gap: theme.spacing[1],
  },
  storeCardSelected: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accentTint,
  },
  storeGlyphCompact: {
    width: 28,
    height: 28,
  },
  storeCheckCompact: {
    top: theme.spacing[2],
    right: theme.spacing[2],
  },
  storeGlyph: {
    width: 36,
    height: 36,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  storeGlyphSelected: {
    backgroundColor: theme.colors.surface1,
  },
  storeText: {
    gap: theme.spacing[0.5],
  },
  storeName: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  storeTagline: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  storeCheck: {
    position: "absolute",
    top: theme.spacing[3],
    right: theme.spacing[3],
    width: 18,
    height: 18,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent,
    alignItems: "center",
    justifyContent: "center",
  },
  storeCheckSelected: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accent,
  },
  optionList: {
    gap: theme.spacing[2],
  },
  branchChoice: {
    gap: theme.spacing[2],
  },
  branchStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    marginLeft: theme.spacing[12],
    paddingHorizontal: theme.spacing[3],
  },
  branchStatusText: {
    marginLeft: theme.spacing[12],
    paddingHorizontal: theme.spacing[3],
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  branchError: {
    marginLeft: theme.spacing[12],
    paddingHorizontal: theme.spacing[3],
    fontSize: theme.fontSize.sm,
    color: theme.colors.statusDanger,
  },
  // A row, so the button is as wide as its contents and still shrinks to the
  // space left after the indent.
  branchRow: {
    flexDirection: "row",
    marginLeft: theme.spacing[12],
  },
  branchAnchor: {
    flexShrink: 1,
    minWidth: 0,
  },
  branchTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    height: theme.spacing[8],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface1,
  },
  // No `flex: 1` here: the button is as wide as its contents, and on phones a zero
  // flex basis gives the branch name no width at all. Shrinking still truncates it.
  branchValue: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  optionCompact: {
    padding: theme.spacing[2],
    gap: theme.spacing[2],
  },
  optionGlyphCompact: {
    width: 28,
    height: 28,
  },
  optionSelected: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accentTint,
  },
  optionGlyph: {
    width: 32,
    height: 32,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  optionGlyphSelected: {
    backgroundColor: theme.colors.surface1,
  },
  optionText: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[0.5],
  },
  optionTitle: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  optionHint: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: theme.borderRadius.base,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent,
    alignItems: "center",
    justifyContent: "center",
  },
  radioSelected: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accent,
  },
  prereqList: {
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
    overflow: "hidden",
  },
  prereqRow: {
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
  },
  prereqRowBorder: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  prereqHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  prereqTrailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  checklistHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  prereqGlyph: {
    width: 18,
    alignItems: "center",
  },
  prereqLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  prereqEntry: {
    gap: theme.spacing[1],
  },
  prereqEntryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  prereqInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  prereqHint: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  prereqNext: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  guideAction: { alignSelf: "flex-start" },
  skeletonRow: {
    gap: theme.spacing[2],
    padding: theme.spacing[4],
  },
  skeletonTitle: {
    width: "45%",
    height: theme.spacing[4],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  skeletonDetail: {
    width: "75%",
    height: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  setupFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: theme.spacing[3],
  },
  setupFooterReason: { flex: 1, minWidth: 0 },
  prereqActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  helpBody: {
    gap: theme.spacing[1],
  },
  helpDetail: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foregroundMuted,
    lineHeight: theme.fontSize.base * 1.4,
  },
  helpFix: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
    lineHeight: theme.fontSize.base * 1.4,
  },
  card: {
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  sourceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flexWrap: "wrap",
  },
  sourceText: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 100,
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
  },
  stepIndex: {
    width: 22,
    height: 22,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  stepIndexText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  stepTitle: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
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
    borderWidth: 1,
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
  phaseCard: {
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[6],
    paddingHorizontal: theme.spacing[4],
  },
  resultIcon: {
    width: 44,
    height: 44,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.accentTint,
    alignItems: "center",
    justifyContent: "center",
  },
  resultHeading: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
    textAlign: "center",
  },
  resultText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foregroundMuted,
    textAlign: "center",
    lineHeight: theme.fontSize.base * 1.5,
  },
  guideBack: {
    alignSelf: "flex-start",
  },
  artPanel: {
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    overflow: "hidden",
  },
  art: {
    width: "100%",
    maxWidth: 380,
    aspectRatio: 420 / 240,
  },
  needed: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  neededTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  command: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface0,
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
  },
  cardAction: {
    alignSelf: "flex-start",
  },
  linkRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[4],
  },
  linkItem: {
    gap: theme.spacing[1],
  },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
  },
  linkText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.accent,
  },
  linkTextHovered: {
    color: theme.colors.accentBright,
  },
  linkError: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.statusDanger,
  },
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    paddingHorizontal: theme.spacing[3],
    height: HEADER_CONTROL_HEIGHT,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.accent,
  },
  triggerText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.accentForeground,
  },
}));
