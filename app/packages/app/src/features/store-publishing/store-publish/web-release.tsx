import {
  memo,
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
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { WebProvider, WebReleaseInspectResponse } from "@getpaseo/protocol/store-submission";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FormTextInput } from "@/components/ui/form-field";
import {
  WEB_PROVIDER_MARK_ICONS,
  webProviderMarkColorMapping,
} from "@/components/icons/web-provider-icons";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { storePublishToolsScriptsResources } from "@/i18n/resources/store-publish-tools-scripts";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { openExternalUrl } from "@/utils/open-external-url";
import { publishFailureMessage } from "./publish-errors";
import { useWebConnection } from "./use-web-connection";
import { PutOnPhoneCard } from "./put-on-phone";
import { putOnPhoneText } from "@/i18n/resources/put-on-phone";
import type { WebConnectionClient, WebConnectionState } from "./web-connection-model";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";

type WebState = WebReleaseInspectResponse["payload"]["providers"][number];
type BadgeVariant = "success" | "warning" | "muted" | "error";
const stepBadges = (t: TFunction) =>
  ({
    found: { label: t("storePublishTools.web.badge.found"), variant: "success" },
    optional: { label: t("storePublishTools.web.badge.optional"), variant: "muted" },
    ready: { label: t("storePublishTools.web.badge.ready"), variant: "success" },
    needed: { label: t("storePublishTools.web.badge.needed"), variant: "warning" },
    connected: { label: t("storePublishTools.web.badge.connected"), variant: "success" },
    linked: { label: t("storePublishTools.web.badge.linked"), variant: "success" },
  }) as const;
const ignoreSetupFileAction = () => {};

/** The result of one CLI run, remembered per provider for the life of the open sheet. */
type WebOutcome =
  | { status: "success"; url: string | null; message: string }
  | { status: "failed"; message: string }
  | { status: "unknown"; message: string };

const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const SetupTerminal = lazy(() =>
  import("@/components/terminal-pane").then((module) => ({ default: module.TerminalPane })),
);
const ThemedCheck = withUnistyles(Check);
const ThemedChevronDown = withUnistyles(ChevronDown);
const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const onAccentColorMapping = (theme: Theme) => ({ color: theme.colors.accentForeground });

/**
 * The provider's readiness from its own reported facts. The label never claims a deployment is
 * live: it describes whether this computer can run the provider's CLI for this project.
 */
function providerBadge(provider: WebState, t: TFunction): { label: string; variant: BadgeVariant } {
  if (provider.id === "replit")
    return { label: t("storePublishTools.web.badge.guided"), variant: "muted" };
  if (provider.canDeploy)
    return { label: t("storePublishTools.web.badge.ready"), variant: "success" };
  if (!provider.cliInstalled)
    return { label: t("storePublishTools.web.badge.cliNeeded"), variant: "warning" };
  if (!provider.tokenSaved && provider.cliAuth !== "authenticated")
    return {
      label: provider.connectionSupported
        ? t("storePublishTools.web.badge.signInNeeded")
        : t("storePublishTools.web.badge.tokenNeeded"),
      variant: "warning",
    };
  return { label: t("storePublishTools.web.badge.linkNeeded"), variant: "warning" };
}

/** Why the provider is not ready, stated from the same booleans the badge reads. */
function providerBlocker(provider: WebState, t: TFunction): string {
  const label = provider.label;
  if (provider.id === "replit") return t("storePublishTools.web.blocker.replit");
  if (provider.canDeploy) return t("storePublishTools.web.blocker.ready");
  if (!provider.cliInstalled)
    return t("storePublishTools.web.blocker.installCli", { provider: label });
  if (!provider.tokenSaved && provider.cliAuth !== "authenticated")
    return provider.connectionSupported
      ? t("storePublishTools.web.blocker.signIn", { provider: label })
      : t("storePublishTools.web.blocker.saveToken", { provider: label });
  // nextStep is provider-reported by the host and cannot be translated.
  if (!provider.linked) {
    return provider.nextStep ?? t("storePublishTools.web.blocker.link");
  }
  return provider.nextStep ?? t("storePublishTools.web.blocker.finish");
}

/** A completed CLI run is a reported result, not proof the site is reachable. */
function outcomeBadge(outcome: WebOutcome, t: TFunction): { label: string; variant: BadgeVariant } {
  if (outcome.status === "success")
    return { label: t("storePublishTools.web.badge.cliFinished"), variant: "success" };
  if (outcome.status === "failed")
    return { label: t("storePublishTools.web.badge.cliFailed"), variant: "error" };
  return { label: t("storePublishTools.web.badge.unconfirmed"), variant: "warning" };
}

/** Guards late async responses from writing state after the sheet has closed. */
function useMountedRef(): { current: boolean } {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}

function errorMessage(_error: unknown, t: TFunction): string {
  return t("storePublishTools.web.error.request");
}

/**
 * Reads hosting providers from the computer. Becoming visible starts the first
 * read, an explicit refresh repeats it, and re-selecting this destination reuses
 * the result instead of paying for the inspection again.
 */
function useWebProviderInspection({
  client,
  cwd,
  visible,
  prefetch,
  onProviders,
}: {
  client: WebConnectionClient | null;
  cwd: string;
  visible: boolean;
  prefetch: boolean;
  onProviders: (providers: WebState[]) => void;
}): { error: string; refresh: () => void } {
  const { t } = useTranslation();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const inspectedRef = useRef<{ client: WebConnectionClient; attempt: number } | null>(null);
  useEffect(() => {
    let active = true;
    if (!client || (!visible && !prefetch)) return () => undefined;
    if (inspectedRef.current?.client === client && inspectedRef.current.attempt === attempt)
      return () => undefined;
    setError("");
    void (async () => {
      try {
        const response = await client.inspectWebRelease({ cwd, includeCliConnection: true });
        if (!active) return;
        inspectedRef.current = { client, attempt };
        onProviders(response.providers);
      } catch (cause) {
        if (active) setError(errorMessage(cause, t));
      }
    })();
    return () => {
      active = false;
    };
  }, [client, cwd, attempt, visible, prefetch, onProviders, t]);
  const refresh = useCallback(() => {
    setError("");
    setAttempt((value) => value + 1);
  }, []);
  return { error, refresh };
}

/** One provider in the selector menu: mark, name and its readiness from the host's own facts. */
const ProviderOption = memo(function ProviderOption({
  provider,
  selected,
  outcome,
  onSelect,
}: {
  provider: WebState;
  selected: boolean;
  outcome: WebOutcome | null;
  onSelect: (provider: WebProvider) => void;
}): ReactElement {
  const { t } = useTranslation();
  const badge = providerBadge(provider, t);
  const result = outcome ? outcomeBadge(outcome, t) : null;
  const ProviderMark = WEB_PROVIDER_MARK_ICONS[provider.id];
  const handleSelect = useCallback(() => onSelect(provider.id), [onSelect, provider.id]);
  const leading = useMemo(
    () => (
      <View style={styles.hostGlyph} testID={`store-publish-web-provider-mark-${provider.id}`}>
        <ProviderMark size={ICON_SIZE.md} uniProps={webProviderMarkColorMapping} />
      </View>
    ),
    [ProviderMark, provider.id],
  );
  const trailing = useMemo(
    () => (
      <View style={styles.hostStatus}>
        <StatusBadge variant={badge.variant} label={badge.label} />
        {result ? <StatusBadge variant={result.variant} label={result.label} /> : null}
      </View>
    ),
    [badge.label, badge.variant, result],
  );
  return (
    <DropdownMenuItem
      testID={`store-publish-web-provider-${provider.id}`}
      selected={selected}
      leading={leading}
      trailing={trailing}
      onSelect={handleSelect}
    >
      {provider.label}
    </DropdownMenuItem>
  );
});

/**
 * Provider choice as one selector, so four providers do not each take a card of height. The
 * trigger shows the current provider's readiness; the detail card below carries the reason.
 */
function ProviderSelect({
  providers,
  current,
  outcomes,
  onSelect,
}: {
  providers: WebState[];
  current: WebState;
  outcomes: Record<string, WebOutcome>;
  onSelect: (provider: WebProvider) => void;
}): ReactElement {
  const { t } = useTranslation();
  const badge = providerBadge(current, t);
  const CurrentMark = WEB_PROVIDER_MARK_ICONS[current.id];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        testID="store-publish-web-provider-select"
        accessibilityRole="button"
        accessibilityLabel={`${t("storePublishTools.web.providers")}: ${current.label}`}
        style={styles.providerTrigger}
      >
        <View style={styles.hostGlyph}>
          <CurrentMark size={ICON_SIZE.md} uniProps={webProviderMarkColorMapping} />
        </View>
        <Text style={styles.hostName} numberOfLines={1}>
          {current.label}
        </Text>
        <StatusBadge variant={badge.variant} label={badge.label} />
        <ThemedChevronDown size={ICON_SIZE.sm} uniProps={mutedColorMapping} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" testID="store-publish-web-provider-menu">
        {providers.map((provider) => (
          <ProviderOption
            key={provider.id}
            provider={provider}
            selected={provider.id === current.id}
            outcome={outcomes[provider.id] ?? null}
            onSelect={onSelect}
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * One setup step. The indicator and badge come from the host's reported facts; a step is never
 * marked done because an operation was merely attempted.
 */
const StepRow = memo(function StepRow({
  index,
  title,
  done,
  badge,
  children,
}: {
  index: number;
  title: string;
  done: boolean;
  badge: { label: string; variant: BadgeVariant };
  children?: ReactNode;
}): ReactElement {
  return (
    <View style={styles.step}>
      <View style={styles.stepHead}>
        <View style={[styles.stepDot, done && styles.stepDotDone]}>
          {done ? (
            <ThemedCheck size={ICON_SIZE.xs} strokeWidth={3} uniProps={onAccentColorMapping} />
          ) : (
            <Text style={styles.stepNumber}>{index}</Text>
          )}
        </View>
        <Text style={styles.stepTitle}>{title}</Text>
        <StatusBadge variant={badge.variant} label={badge.label} />
      </View>
      {children}
    </View>
  );
});

function ReviewRow({ label, value }: { label: string; value: string }): ReactElement {
  return (
    <View style={styles.reviewRow}>
      <Text style={styles.reviewLabel}>{label}</Text>
      <Text style={styles.reviewValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function WebResultCard({
  providerLabel,
  outcome,
  openFailed,
  onOpen,
  onReview,
}: {
  providerLabel: string;
  outcome: Extract<WebOutcome, { status: "success" }>;
  openFailed: boolean;
  onOpen: (url: string) => void;
  onReview: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const handleOpen = useCallback(() => {
    if (outcome.url) onOpen(outcome.url);
  }, [onOpen, outcome.url]);
  return (
    <View style={styles.card} accessibilityLiveRegion="polite" testID="store-publish-web-result">
      <View style={styles.cardHead}>
        <Text accessibilityRole="header" style={styles.heading}>
          {t("storePublishTools.web.result.title")}
        </Text>
        <StatusBadge
          variant="success"
          label={t("storePublishTools.web.result.reportedBy", { provider: providerLabel })}
        />
      </View>
      <Text style={styles.bodyText}>{outcome.message}</Text>
      {outcome.url ? (
        <>
          <Text style={styles.mono}>{outcome.url}</Text>
          <Button variant="secondary" onPress={handleOpen} testID="store-publish-web-open">
            {t("storePublishTools.web.result.openSite")}
          </Button>
        </>
      ) : null}
      {openFailed ? (
        <Text style={styles.cardHint}>{t("storePublishTools.web.result.openFailed")}</Text>
      ) : null}
      <Text style={styles.cardHint}>{t("storePublishTools.web.result.unverified")}</Text>
      <Button variant="secondary" onPress={onReview}>
        {t("storePublishTools.web.result.reviewAnother")}
      </Button>
    </View>
  );
}

function GuidedCard({
  configured,
  onRefresh,
}: {
  configured: boolean;
  onRefresh: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [openFailed, setOpenFailed] = useState(false);
  const openReplit = useCallback(() => {
    setOpenFailed(false);
    void openExternalUrl("https://replit.com/~").catch(() => setOpenFailed(true));
  }, []);
  return (
    <View style={styles.card} testID="store-publish-web-guided">
      <Text style={styles.cardTitle}>{t("storePublishTools.web.guided.title")}</Text>
      <Text style={styles.cardHint}>
        {configured
          ? t("storePublishTools.web.guided.configured")
          : t("storePublishTools.web.guided.notConfigured")}
      </Text>
      <Button variant="default" onPress={openReplit} testID="store-publish-web-open-replit">
        {t("storePublishTools.web.guided.openReplit")}
      </Button>
      {openFailed ? (
        <Text style={styles.cardHint}>{t("storePublishTools.web.guided.openFailed")}</Text>
      ) : null}
      <Button
        variant="secondary"
        onPress={onRefresh}
        testID="store-publish-web-recheck"
        style={styles.cardAction}
      >
        {t("storePublishTools.web.checkAgain")}
      </Button>
    </View>
  );
}

/** The provider's real setup steps. Each row reports what the host found, not an assumption. */
function WebSetupSteps({
  current,
  busy,
  tokenDraft,
  onTokenChange,
  onSaveToken,
  onInstall,
  onLogin,
  onLink,
}: {
  current: WebState;
  busy: boolean;
  tokenDraft: string;
  onTokenChange: (value: string) => void;
  onSaveToken: () => void;
  onInstall: () => void;
  onLogin: () => void;
  onLink: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const badges = stepBadges(t);
  return (
    <View style={styles.card} testID="store-publish-web-setup">
      <StepRow
        index={1}
        title={t("storePublishTools.web.step.config.title")}
        done={current.configured}
        badge={current.configured ? badges.found : badges.optional}
      >
        <Text style={styles.cardHint}>
          {current.configured
            ? t("storePublishTools.web.step.config.found", {
                paths: current.configPaths.join(", "),
              })
            : t("storePublishTools.web.step.config.none", { provider: current.label })}
        </Text>
      </StepRow>
      <StepRow
        index={2}
        title={t("storePublishTools.web.step.cli.title")}
        done={current.cliInstalled}
        badge={current.cliInstalled ? badges.ready : badges.needed}
      >
        <Text style={styles.cardHint}>
          {current.cliInstalled
            ? t("storePublishTools.web.step.cli.available", { command: current.cliCommand })
            : t("storePublishTools.web.step.cli.missing", { provider: current.label })}
        </Text>
        {!current.cliInstalled && current.installRecipeId ? (
          <Button
            variant="secondary"
            size="sm"
            onPress={onInstall}
            disabled={busy}
            testID="store-publish-web-install"
            style={styles.cardAction}
          >
            {t("storePublishTools.web.step.cli.install", { provider: current.label })}
          </Button>
        ) : null}
      </StepRow>
      <WebAccountStep
        current={current}
        busy={busy}
        tokenDraft={tokenDraft}
        onTokenChange={onTokenChange}
        onSaveToken={onSaveToken}
        onLogin={onLogin}
      />
      <WebDestinationStep current={current} busy={busy} onLink={onLink} />
    </View>
  );
}

function WebAccountStep({
  current,
  busy,
  tokenDraft,
  onTokenChange,
  onSaveToken,
  onLogin,
}: {
  current: WebState;
  busy: boolean;
  tokenDraft: string;
  onTokenChange: (value: string) => void;
  onSaveToken: () => void;
  onLogin: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const badges = stepBadges(t);
  const connected = current.tokenSaved || current.cliAuth === "authenticated";
  let accountHint = t("storePublishTools.web.step.account.hint");
  if (current.cliAuth === "authenticated")
    accountHint = t("storePublishTools.web.step.account.signedIn", { provider: current.label });
  else if (current.tokenSaved) accountHint = t("storePublishTools.web.step.account.tokenSaved");
  return (
    <StepRow
      index={3}
      title={
        current.connectionSupported
          ? t("storePublishTools.web.step.account.title")
          : t("storePublishTools.web.step.account.tokenTitle")
      }
      done={connected}
      badge={connected ? badges.connected : badges.needed}
    >
      {current.connectionSupported ? (
        <>
          <Text style={styles.cardHint}>{accountHint}</Text>
          {current.cliAuth !== "authenticated" ? (
            <Button
              variant={current.tokenSaved ? "secondary" : "default"}
              onPress={onLogin}
              disabled={busy || !current.cliInstalled}
              testID="store-publish-web-login"
            >
              {current.tokenSaved
                ? t("storePublishTools.web.step.account.useSignIn", { provider: current.label })
                : t("storePublishTools.web.step.account.signIn", { provider: current.label })}
            </Button>
          ) : null}
          <SettingsDisclosureRow
            title={t("storePublishTools.web.step.account.advanced")}
            defaultOpen={false}
            testID="store-publish-web-token-advanced"
          >
            <WebTokenEntry
              current={current}
              busy={busy}
              tokenDraft={tokenDraft}
              onTokenChange={onTokenChange}
              onSaveToken={onSaveToken}
            />
          </SettingsDisclosureRow>
        </>
      ) : (
        <WebTokenEntry
          current={current}
          busy={busy}
          tokenDraft={tokenDraft}
          onTokenChange={onTokenChange}
          onSaveToken={onSaveToken}
        />
      )}
    </StepRow>
  );
}

type WebProviderText = keyof (typeof storePublishToolsScriptsResources)["en"]["webProviders"];

/** Falls back to bundled English when the namespace is not registered (component tests). */
function webProviderText(t: TFunction, key: WebProviderText): string {
  const path = `storePublishTools.webProviders.${key}` as const;
  const translated = t(path);
  return translated && translated !== path
    ? translated
    : storePublishToolsScriptsResources.en.webProviders[key];
}

function ExtraProvidersNotice({ serverId }: { serverId: string }): ReactElement | null {
  const { t } = useTranslation();
  // COMPAT(storePublishWebExtraProviders): added 2026-11-25, remove the gate after 2027-05-25.
  const supported = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.features?.storePublishWebExtraProviders === true,
  );
  return supported ? null : (
    <Text style={styles.cardHint} testID="store-publish-web-update-host">
      {webProviderText(t, "updateHost")}
    </Text>
  );
}

function WebDestinationStep({
  current,
  busy,
  onLink,
}: {
  current: WebState;
  busy: boolean;
  onLink: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const badges = stepBadges(t);
  const linked = current.linked;
  const connected = current.tokenSaved || current.cliAuth === "authenticated";
  let action: ReactNode = null;
  // Some providers name their destination in a project file, so there is nothing to link.
  const fromFile = current.linkSupported === false;
  if (current.connectionSupported && !fromFile)
    action = (
      <Button
        variant="secondary"
        onPress={onLink}
        disabled={busy || !current.cliInstalled || !connected}
        testID="store-publish-web-link"
      >
        {linked
          ? t("storePublishTools.web.step.destination.change")
          : t("storePublishTools.web.step.destination.choose")}
      </Button>
    );
  else if (!linked) action = <Text style={styles.cardHint}>{current.nextStep}</Text>;
  return (
    <StepRow
      index={4}
      title={t("storePublishTools.web.step.destination.title")}
      done={linked}
      badge={linked ? badges.linked : badges.needed}
    >
      <Text style={styles.cardHint}>
        {fromFile && linked ? webProviderText(t, "fromProjectFile") : null}
        {!fromFile && linked ? t("storePublishTools.web.step.destination.linked") : null}
        {!linked ? t("storePublishTools.web.step.destination.unlinked") : null}
      </Text>
      {action}
    </StepRow>
  );
}

function WebTokenEntry({
  current,
  busy,
  tokenDraft,
  onTokenChange,
  onSaveToken,
}: {
  current: WebState;
  busy: boolean;
  tokenDraft: string;
  onTokenChange: (value: string) => void;
  onSaveToken: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      <Text style={styles.cardHint}>
        {current.tokenSaved
          ? t("storePublishTools.web.token.saved")
          : t("storePublishTools.web.token.create", { provider: current.label })}
      </Text>
      {!current.tokenSaved ? (
        <>
          <FormTextInput
            key={current.id}
            initialValue={tokenDraft}
            onChangeText={onTokenChange}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={t("storePublishTools.web.token.placeholder", { provider: current.label })}
            accessibilityLabel={t("storePublishTools.web.token.label", { provider: current.label })}
            testID="store-publish-web-token-input"
            style={styles.input}
          />
          <Button
            variant="secondary"
            size="sm"
            onPress={onSaveToken}
            disabled={busy || tokenDraft.trim().length === 0}
            testID="store-publish-web-token-save"
            style={styles.cardAction}
          >
            {t("storePublishTools.web.token.save")}
          </Button>
        </>
      ) : null}
    </>
  );
}

function WebReviewCard({
  current,
  ack,
  busy,
  uncertain,
  message,
  deployLabel,
  hint,
  onToggleAck,
  onDeploy,
  onReview,
  forPhone,
}: {
  forPhone: boolean;
  current: WebState;
  ack: boolean;
  busy: boolean;
  uncertain: boolean;
  message: string;
  deployLabel: string;
  hint: string;
  onToggleAck: () => void;
  onDeploy: () => void;
  onReview: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const ackAccessibilityState = useMemo(() => ({ checked: ack }), [ack]);
  return (
    <View style={styles.card} testID="store-publish-web-review">
      <Text accessibilityRole="header" style={styles.heading}>
        {t("storePublishTools.web.review.title")}
      </Text>
      <View style={styles.reviewRows}>
        <ReviewRow label={t("storePublishTools.web.review.destination")} value={current.label} />
        {current.destination ? (
          <ReviewRow
            label={t("storePublishTools.web.review.providerProject")}
            value={current.destination}
          />
        ) : null}
        <ReviewRow
          label={t("storePublishTools.web.review.source")}
          value={t("storePublishTools.web.review.currentWorkspace")}
        />
      </View>
      <Text style={styles.cardHint}>
        {t("storePublishTools.web.review.notice", { provider: current.label })}
      </Text>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={ackAccessibilityState}
        testID="store-publish-web-ack"
        onPress={onToggleAck}
        style={styles.ack}
      >
        <View style={[styles.ackBox, ack && styles.ackBoxChecked]}>
          {ack ? (
            <ThemedCheck size={ICON_SIZE.xs} strokeWidth={3} uniProps={onAccentColorMapping} />
          ) : null}
        </View>
        <Text style={styles.ackText}>
          {t("storePublishTools.web.review.ack", { provider: current.label })}
          {forPhone ? ` ${putOnPhoneText.anyone}` : ""}
        </Text>
      </Pressable>
      <Button
        variant="default"
        onPress={onDeploy}
        disabled={!ack || busy || uncertain || !current.canDeploy}
        testID="store-publish-web-run"
      >
        {deployLabel}
      </Button>
      {hint ? <Text style={styles.cardHint}>{hint}</Text> : null}
      {uncertain ? (
        <Button variant="secondary" onPress={onReview} testID="store-publish-web-retry">
          {t("storePublishTools.web.review.recheck")}
        </Button>
      ) : null}
      {message ? (
        <Text style={styles.message} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
    </View>
  );
}

/** Web hosting: detect a provider, walk through setup, then deploy with its CLI. */
function WebSetupLoading() {
  const { t } = useTranslation();
  return <Text style={styles.cardHint}>{t("storePublishTools.web.connection.opening")}</Text>;
}
const SETUP_TERMINAL_FALLBACK = <WebSetupLoading />;

function WebConnectionCard({
  providerId,
  state,
  serverId,
  cwd,
  visible,
  onCancel,
}: {
  providerId: WebProvider;
  state: WebConnectionState;
  serverId: string;
  cwd: string;
  visible: boolean;
  onCancel: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (state.provider !== providerId)
    return state.running ? (
      <Text style={styles.cardHint}>
        {t("storePublishTools.web.connection.openFor", { provider: state.provider })}
      </Text>
    ) : null;
  if (!state.running && !state.message) return null;
  return (
    <View style={styles.card} testID="store-publish-web-connection">
      <Text style={styles.cardTitle}>{t("storePublishTools.web.connection.title")}</Text>
      <Text style={styles.cardHint} accessibilityLiveRegion="polite">
        {state.message}
      </Text>
      {visible && state.terminalId ? (
        <View style={styles.setupTerminal}>
          <Suspense fallback={SETUP_TERMINAL_FALLBACK}>
            <SetupTerminal
              serverId={serverId}
              cwd={cwd}
              terminalId={state.terminalId}
              isWorkspaceFocused={visible}
              isPaneFocused={visible}
              onOpenFileExplorer={ignoreSetupFileAction}
              onOpenPath={ignoreSetupFileAction}
            />
          </Suspense>
        </View>
      ) : null}
      {state.running ? (
        <Button
          variant="secondary"
          onPress={onCancel}
          disabled={state.busy}
          testID="store-publish-web-setup-cancel"
        >
          {t("storePublishTools.web.connection.cancel")}
        </Button>
      ) : null}
    </View>
  );
}

function webDeployReview(
  current: WebState,
  deploying: boolean,
  uncertain: boolean,
  ack: boolean,
  t: TFunction,
) {
  let deployLabel = t("storePublishTools.web.deploy.label", { provider: current.label });
  if (deploying) deployLabel = t("storePublishTools.web.deploy.deploying");
  else if (uncertain) deployLabel = t("storePublishTools.web.deploy.checkFirst");
  let deployHint = "";
  if (!current.canDeploy) deployHint = providerBlocker(current, t);
  else if (!ack) deployHint = t("storePublishTools.web.deploy.confirmHint");
  return { deployLabel, deployHint };
}

function WebOutcomeNotice({ outcome }: { outcome: WebOutcome | null }): ReactElement | null {
  const { t } = useTranslation();
  if (outcome?.status === "failed")
    return (
      <Alert
        variant="error"
        title={t("storePublishTools.web.outcome.failed")}
        description={outcome.message}
        testID="store-publish-web-failed"
      />
    );
  if (outcome?.status === "unknown")
    return (
      <Alert
        variant="warning"
        title={t("storePublishTools.web.outcome.unknown")}
        description={outcome.message}
        testID="store-publish-web-uncertain"
      />
    );
  return null;
}

export function WebReleasePanel({
  ...props
}: {
  serverId: string;
  cwd: string;
  visible?: boolean;
  prefetch?: boolean;
  onBusyChange?: (busy: boolean) => void;
}): ReactElement {
  return <ScopedWebReleasePanel key={`${props.serverId}:${props.cwd}`} {...props} />;
}

function forProvider<T, F>(values: Record<string, T>, id: string | null, fallback: F): T | F {
  return (id ? values[id] : undefined) ?? fallback;
}

/** Keeps the chosen host while it is listed, else prefers one that can deploy. */
function chooseProvider<
  I extends string,
  T extends { id: I; canDeploy?: boolean; configured?: boolean },
>(providers: readonly T[], current: I | null): I | null {
  if (current && providers.some((provider) => provider.id === current)) return current;
  const fallback =
    providers.find((provider) => provider.canDeploy) ??
    providers.find((provider) => provider.configured) ??
    providers[0];
  return fallback?.id ?? null;
}

function ScopedWebReleasePanel({
  serverId,
  cwd,
  onBusyChange,
  visible = true,
  prefetch,
}: {
  serverId: string;
  cwd: string;
  onBusyChange?: (busy: boolean) => void;
  visible?: boolean;
  prefetch?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const mounted = useMountedRef();
  const [providers, setProviders] = useState<WebState[] | null>(null);
  const [selected, setSelected] = useState<WebProvider | null>(null);
  const [tokenDrafts, setTokenDrafts] = useState<Partial<Record<WebProvider, string>>>({});
  const [ack, setAck] = useState(false);
  const [forPhone, setForPhone] = useState(false);
  const startForPhone = useCallback(() => {
    setForPhone(true);
    setAck(false);
  }, []);
  const [busy, setBusy] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [message, setMessage] = useState("");
  const [outcomes, setOutcomes] = useState<Record<string, WebOutcome>>({});
  const [openFailed, setOpenFailed] = useState(false);
  const runningRef = useRef(false);
  const connection = useWebConnection(cwd, { client, visible, onProviders: setProviders });
  const applyProviders = useCallback(
    (next: WebState[]) => {
      setProviders(next);
      connection.model.applyProviders(next);
    },
    [connection.model],
  );
  const inspection = useWebProviderInspection({
    client,
    cwd,
    visible,
    prefetch: prefetch === true,
    onProviders: applyProviders,
  });
  const error = inspection.error;
  const setupRunning = connection.state.running;
  const setupBusy = connection.state.busy;
  const webBusy = busy || setupBusy || setupRunning;
  const setup = useCallback(
    (action: "login" | "link" | "cancel") => {
      if (!selected || runningRef.current || setupBusy) return;
      setAck(false);
      setOutcomes((previous) => {
        // Account setup cannot resolve an unconfirmed deployment. Only the
        // existing explicit provider-check recovery clears that outcome.
        if (previous[selected]?.status === "unknown") return previous;
        const next = { ...previous };
        delete next[selected];
        return next;
      });
      void connection.model.execute(selected, action);
    },
    [selected, setupBusy, connection.model],
  );
  const login = useCallback(() => setup("login"), [setup]);
  const link = useCallback(() => setup("link"), [setup]);
  const cancelSetup = useCallback(() => setup("cancel"), [setup]);

  useEffect(() => {
    if (!providers) return;
    setSelected((current) => chooseProvider(providers, current));
  }, [providers]);

  const current = providers?.find((provider) => provider.id === selected) ?? null;
  const tokenDraft = forProvider(tokenDrafts, selected, "");
  const outcome = forProvider(outcomes, selected, null);
  const uncertain = outcome?.status === "unknown";
  const refresh = inspection.refresh;
  const selectProvider = useCallback((provider: WebProvider) => {
    setSelected(provider);
    setAck(false);
    setMessage("");
    setOpenFailed(false);
  }, []);
  const toggleAck = useCallback(() => setAck((value) => !value), []);
  const handleTokenChange = useCallback(
    (value: string) => {
      if (selected) setTokenDrafts((drafts) => ({ ...drafts, [selected]: value }));
    },
    [selected],
  );

  const install = useCallback(async () => {
    if (!client || !current?.installRecipeId || runningRef.current) return;
    runningRef.current = true;
    setBusy(true);
    setMessage("");
    onBusyChange?.(true);
    try {
      const response = await client.installWebTool({
        cwd,
        provider: current.id,
        recipeId: current.installRecipeId,
      });
      if (mounted.current) setMessage(response.message);
      if (response.status === "completed") refresh();
    } catch {
      if (mounted.current) {
        setMessage(t("storePublishTools.web.install.failed"));
      }
    } finally {
      runningRef.current = false;
      if (mounted.current) setBusy(false);
      onBusyChange?.(false);
    }
  }, [client, cwd, current, mounted, onBusyChange, refresh, t]);

  const saveToken = useCallback(async () => {
    if (!client || !current || !tokenDraft.trim() || runningRef.current) return;
    runningRef.current = true;
    setBusy(true);
    setMessage("");
    onBusyChange?.(true);
    try {
      const response = await client.saveWebToken({
        cwd,
        provider: current.id,
        token: tokenDraft,
      });
      if (mounted.current) {
        setMessage(response.message);
        if (response.status === "saved")
          setTokenDrafts((drafts) => ({ ...drafts, [current.id]: "" }));
      }
      if (response.status === "saved") refresh();
    } catch {
      if (mounted.current) {
        setMessage(t("storePublishTools.web.token.saveFailed"));
      }
    } finally {
      runningRef.current = false;
      if (mounted.current) setBusy(false);
      onBusyChange?.(false);
    }
  }, [client, cwd, current, mounted, onBusyChange, refresh, tokenDraft, t]);

  const deploy = useCallback(async () => {
    if (
      !client ||
      !current?.canDeploy ||
      !ack ||
      runningRef.current ||
      uncertain ||
      setupRunning ||
      setupBusy
    )
      return;
    const providerId = current.id;
    runningRef.current = true;
    setBusy(true);
    setDeploying(true);
    setMessage("");
    setOpenFailed(false);
    onBusyChange?.(true);
    try {
      const response = await client.runWebRelease({
        cwd,
        provider: providerId,
        ...(current.cliAuth === "authenticated" ? { useCliConnection: true } : {}),
      });
      if (mounted.current) {
        setOutcomes((previous) => ({
          ...previous,
          [providerId]:
            response.status === "completed"
              ? { status: "success", url: response.url, message: response.message }
              : { status: "failed", message: publishFailureMessage(response.message) },
        }));
      }
    } catch {
      if (mounted.current) {
        setOutcomes((previous) => ({
          ...previous,
          [providerId]: {
            status: "unknown",
            message: t("storePublishTools.web.deploy.unknown"),
          },
        }));
      }
    } finally {
      runningRef.current = false;
      if (mounted.current) {
        setBusy(false);
        setDeploying(false);
      }
      onBusyChange?.(false);
    }
  }, [client, cwd, current, ack, mounted, onBusyChange, uncertain, setupRunning, setupBusy, t]);

  const reviewAnother = useCallback(() => {
    setAck(false);
    setMessage("");
    setOpenFailed(false);
    if (selected) {
      setOutcomes((previous) => {
        const next = { ...previous };
        delete next[selected];
        return next;
      });
    }
    refresh();
  }, [refresh, selected]);
  const openSite = useCallback((url: string) => {
    setOpenFailed(false);
    void openExternalUrl(url).catch(() => setOpenFailed(true));
  }, []);

  if (!client) {
    return (
      <Alert
        variant="warning"
        title={t("storePublishTools.web.connect.title")}
        description={t("storePublishTools.web.connect.description")}
      />
    );
  }
  if (error) {
    return (
      <Alert variant="error" title={t("storePublishTools.web.inspect.failed")} description={error}>
        <Button variant="secondary" onPress={refresh} testID="store-publish-web-inspect-retry">
          {t("storePublishTools.web.inspect.retry")}
        </Button>
      </Alert>
    );
  }
  if (!providers) {
    return (
      <View style={styles.centered}>
        <ThemedLoadingSpinner size="small" uniProps={mutedColorMapping} />
        <Text style={styles.bodyText}>{t("storePublishTools.web.inspect.checking")}</Text>
      </View>
    );
  }
  if (providers.length === 0) {
    return (
      <View style={styles.card} testID="store-publish-web-empty">
        <Text style={styles.cardTitle}>{t("storePublishTools.web.empty.title")}</Text>
        <Text style={styles.cardHint}>{t("storePublishTools.web.empty.hint")}</Text>
        <Button
          variant="secondary"
          onPress={refresh}
          testID="store-publish-web-empty-recheck"
          style={styles.cardAction}
        >
          {t("storePublishTools.web.checkAgain")}
        </Button>
      </View>
    );
  }
  if (!current) {
    return (
      <View style={styles.centered}>
        <ThemedLoadingSpinner size="small" uniProps={mutedColorMapping} />
        <Text style={styles.bodyText}>{t("storePublishTools.web.inspect.checking")}</Text>
      </View>
    );
  }

  const successOutcome = outcome?.status === "success" ? outcome : null;
  const { deployLabel, deployHint } = webDeployReview(current, deploying, uncertain, ack, t);

  return (
    <>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={styles.heading}>
          {t("storePublishTools.web.title")}
        </Text>
        <Text style={styles.status}>{t("storePublishTools.web.subtitle")}</Text>
      </View>
      <WebOutcomeNotice outcome={outcome} />
      <View style={styles.columns} testID="store-publish-web">
        <ProviderSelect
          providers={providers}
          current={current}
          outcomes={outcomes}
          onSelect={selectProvider}
        />
        <ExtraProvidersNotice serverId={serverId} />
        <PutOnPhoneCard
          serverId={serverId}
          cwd={cwd}
          provider={current.id}
          publishedUrl={successOutcome?.url ?? null}
          onStart={startForPhone}
        />
        <View style={styles.detailColumn}>
          <View style={styles.card} testID="store-publish-web-current">
            <Text style={styles.cardHint}>{current.detail}</Text>
          </View>
          {current.id === "replit" ? (
            <GuidedCard configured={current.configured} onRefresh={refresh} />
          ) : (
            <>
              <WebSetupSteps
                current={current}
                busy={webBusy}
                tokenDraft={tokenDraft}
                onTokenChange={handleTokenChange}
                onSaveToken={saveToken}
                onInstall={install}
                onLogin={login}
                onLink={link}
              />
              <WebConnectionCard
                providerId={current.id}
                state={connection.state}
                serverId={serverId}
                cwd={cwd}
                visible={visible}
                onCancel={cancelSetup}
              />
              {successOutcome ? (
                <WebResultCard
                  providerLabel={current.label}
                  outcome={successOutcome}
                  openFailed={openFailed}
                  onOpen={openSite}
                  onReview={reviewAnother}
                />
              ) : (
                <WebReviewCard
                  forPhone={forPhone}
                  current={current}
                  ack={ack}
                  busy={webBusy}
                  uncertain={uncertain}
                  message={message}
                  deployLabel={deployLabel}
                  hint={deployHint}
                  onToggleAck={toggleAck}
                  onDeploy={deploy}
                  onReview={reviewAnother}
                />
              )}
            </>
          )}
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  setupTerminal: { height: theme.spacing[20] * 4, minWidth: 0, overflow: "hidden" },
  centered: {
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[6],
  },
  intro: {
    gap: theme.spacing[2],
  },
  columns: {
    gap: theme.spacing[4],
  },
  providerTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minWidth: 0,
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  detailColumn: {
    minWidth: 0,
    gap: theme.spacing[4],
  },
  hostGlyph: {
    width: 32,
    height: 32,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  hostName: {
    flex: 1,
    minWidth: 0,
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  hostStatus: {
    alignItems: "flex-end",
    gap: theme.spacing[1],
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
  cardText: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[1],
  },
  cardTitle: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  heading: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  bodyText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foregroundMuted,
    lineHeight: theme.fontSize.base * 1.5,
  },
  status: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foregroundMuted,
    lineHeight: theme.fontSize.base * 1.5,
  },
  cardHint: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  cardAction: { alignSelf: "flex-start" },
  message: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  mono: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  step: {
    gap: theme.spacing[2],
    paddingBottom: theme.spacing[3],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  stepHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  stepDot: {
    width: 20,
    height: 20,
    borderRadius: theme.borderRadius.full,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDotDone: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accent,
  },
  stepNumber: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  stepTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  reviewRows: {
    gap: theme.spacing[2],
  },
  reviewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  reviewLabel: {
    minWidth: 84,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  reviewValue: {
    flexShrink: 1,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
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
}));
