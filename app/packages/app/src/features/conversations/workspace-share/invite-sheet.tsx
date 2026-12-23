import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Eye from "lucide-react-native/icons/eye";
import MessageSquare from "lucide-react-native/icons/message-square";
import type { WorkspaceShareMode, WorkspaceShareSummary } from "@getpaseo/protocol/workspace-share";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { ChoiceCard } from "@/components/ui/choice-card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/contexts/toast-context";
import { useHostFeature } from "@/runtime/host-features";
import { settingsStyles } from "@/styles/settings";
import {
  DEFAULT_SHARE_DURATION,
  SHARE_DURATION_CHOICES,
  formatShareTime,
  modeSkipsApproval,
  shareErrorCode,
  shareForChat,
  shareReason,
  shareTerms,
  type ShareDurationChoice,
} from "./model";
import { JoinedComputers } from "./joined-computers";
import { sharedChatStyles as styles } from "./styles";
import { sharesChanged, useOwnerShares } from "./use-owner-shares";

export interface InviteSheetProps {
  serverId: string;
  agentId: string;
  onClose: () => void;
}

type OwnerClient = ReturnType<typeof useOwnerShares>["client"];

interface Inspection {
  code: string | null;
  /** The chat's permission mode now, named in the warning. */
  mode: string | null;
  lanOnly: boolean;
}

/** Asks the computer about the chat again whenever `revision` changes. */
function useInspection(
  client: OwnerClient,
  agentId: string,
  revision: string,
  onError: (code: string) => void,
): Inspection | null {
  const [inspection, setInspection] = useState<Inspection | null>(null);
  useEffect(() => {
    if (!client) return;
    let current = true;
    void client.inspectWorkspaceShare(agentId).then(
      (result) => {
        if (current)
          setInspection({
            code: result.code,
            mode: result.mode ?? null,
            lanOnly: result.reachable.lan && !result.reachable.relay,
          });
        return undefined;
      },
      (error: unknown) => {
        if (current) onError(shareErrorCode(error));
      },
    );
    return () => {
      current = false;
    };
  }, [agentId, client, onError, revision]);
  return inspection;
}

/** The Owner's actions on this chat's share. */
function useShareActions(
  client: OwnerClient,
  serverId: string,
  agentId: string,
  share: WorkspaceShareSummary | null,
) {
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // A failed action asks the computer again, so a changed chat is described afresh.
  const [attempt, setAttempt] = useState(0);
  const live = share !== null && share.state !== "ended";
  const inspection = useInspection(
    client,
    agentId,
    `${live}:${share?.state ?? ""}:${attempt}`,
    setFailure,
  );

  const act = useCallback(
    async (work: () => Promise<void>) => {
      setBusy(true);
      setFailure(null);
      try {
        await work();
      } catch (error) {
        setFailure(shareErrorCode(error));
        setAttempt((value) => value + 1);
      } finally {
        setBusy(false);
        sharesChanged(serverId);
      }
    },
    [serverId],
  );

  const create = useCallback(
    (choice: { mode: WorkspaceShareMode; duration: ShareDurationChoice }) =>
      void act(async () => {
        // Pressing Create, with the list of what the link allows in view, is the Owner accepting
        // it; the computer still refuses without that acceptance.
        const durationMs = SHARE_DURATION_CHOICES.find((c) => c.value === choice.duration)?.ms;
        const created = await client!.createWorkspaceShare(agentId, true, {
          mode: choice.mode,
          durationMs,
        });
        setLink(created.invitation);
      }),
    [act, agentId, client],
  );
  const stop = useCallback(
    (target: WorkspaceShareSummary) =>
      void act(async () => {
        await client!.revokeWorkspaceShare(target.id);
        setLink(null);
      }),
    [act, client],
  );
  const renew = useCallback(
    (target: WorkspaceShareSummary) =>
      void act(async () => {
        await client!.renewWorkspaceShare(target.id);
      }),
    [act, client],
  );

  return { ready: Boolean(client), inspection, link, busy, failure, create, stop, renew };
}

/** What a link lets people do and not do, as a short list the Owner can fold away. */
function Terms({ mode, chatMode }: { mode: WorkspaceShareMode; chatMode: string | null }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const terms = shareTerms(mode);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <View style={[settingsStyles.card, styles.card]} testID="shared-chat-warning">
      <Button
        variant="ghost"
        size="sm"
        leftIcon={Chevron}
        onPress={toggle}
        accessibilityState={{ expanded: open }}
        style={styles.termsHeader}
        testID="shared-chat-terms-toggle"
      >
        {t("sharedChat.detailsTitle")}
      </Button>
      {open ? (
        <View style={styles.termsList} testID="shared-chat-terms">
          {terms.can.map((key) => (
            <Text key={key} style={styles.body} testID={`shared-chat-term-${key}`}>
              {"\u2022 "}
              {t(`sharedChat.${key}`)}
            </Text>
          ))}
          {terms.cannot.map((key) => (
            <Text key={key} style={styles.body} testID={`shared-chat-term-${key}`}>
              {"\u2022 "}
              {t(`sharedChat.${key}`)}
            </Text>
          ))}
          <Text style={styles.body}>{t("sharedChat.limitsLine")}</Text>
        </View>
      ) : null}
      {mode === "send" && modeSkipsApproval(chatMode) ? (
        <View style={styles.termsList} testID="shared-chat-mode">
          <StatusBadge label={t("sharedChat.modeBadge", { mode: chatMode })} variant="warning" />
        </View>
      ) : null}
    </View>
  );
}

/** The two things an Owner chooses before a link exists: what people can do, and for how long. */
function Choices({
  mode,
  duration,
  viewOnlySupported,
  onMode,
  onDuration,
}: {
  mode: WorkspaceShareMode;
  duration: ShareDurationChoice;
  viewOnlySupported: boolean;
  onMode: (mode: WorkspaceShareMode) => void;
  onDuration: (duration: ShareDurationChoice) => void;
}) {
  const { t } = useTranslation();
  const chooseView = useCallback(() => onMode("view"), [onMode]);
  const chooseSend = useCallback(() => onMode("send"), [onMode]);
  const options = useMemo(
    () =>
      SHARE_DURATION_CHOICES.map((choice) => ({
        value: choice.value,
        label: t(`sharedChat.${choice.label}`),
        testID: `shared-chat-duration-${choice.value}`,
      })),
    [t],
  );
  return (
    <View style={styles.content}>
      <Text style={styles.label}>{t("sharedChat.accessLabel")}</Text>
      <View style={styles.choices} accessibilityRole="radiogroup">
        {viewOnlySupported ? (
          <ChoiceCard
            title={t("sharedChat.viewOnly")}
            description={t("sharedChat.viewOnlyHint")}
            Icon={Eye}
            selected={mode === "view"}
            testID="shared-chat-mode-view"
            onPress={chooseView}
          />
        ) : null}
        <ChoiceCard
          title={t("sharedChat.canSend")}
          description={t("sharedChat.canSendHint")}
          Icon={MessageSquare}
          selected={mode === "send"}
          testID="shared-chat-mode-send"
          onPress={chooseSend}
        />
      </View>
      {viewOnlySupported ? null : (
        <Text style={styles.body} testID="shared-chat-view-only-unsupported">
          {t("sharedChat.viewOnlyOlder")}
        </Text>
      )}
      <Text style={styles.label}>{t("sharedChat.durationLabel")}</Text>
      <SegmentedControl
        options={options}
        value={duration}
        onValueChange={onDuration}
        variant="grouped"
        fill
        testID="shared-chat-duration"
      />
    </View>
  );
}

/** Shown once, right after the link is created. */
function LinkCard({ link, lanOnly }: { link: string; lanOnly: boolean }) {
  const { t } = useTranslation();
  const toast = useToast();
  const copy = useCallback(async () => {
    try {
      await Clipboard.setStringAsync(link);
      toast.copied(t("sharedChat.copied"));
    } catch {
      toast.error(t("sharedChat.failed", { code: "WORKSPACE_SHARE_UNAVAILABLE" }));
    }
  }, [link, t, toast]);
  return (
    <View style={[settingsStyles.card, styles.card]}>
      <Text style={styles.label}>{t("sharedChat.link")}</Text>
      <Text selectable style={styles.code} numberOfLines={4} testID="shared-chat-invitation">
        {link}
      </Text>
      <Text style={styles.body}>{t("sharedChat.linkHint")}</Text>
      {lanOnly ? <Text style={styles.body}>{t("sharedChat.lanOnly")}</Text> : null}
      <Button onPress={copy} style={styles.fullWidth} testID="shared-chat-copy">
        {t("sharedChat.copy")}
      </Button>
    </View>
  );
}

/** Why sharing is unavailable or the last action failed. */
function ShareProblem({ code }: { code: string | null }) {
  const { t } = useTranslation();
  if (!code) return null;
  const reason = shareReason(code);
  return (
    <Text style={styles.error} accessibilityRole="alert" testID="shared-chat-error">
      {t(`sharedChat.${reason.key}`, { code: reason.code })}
    </Text>
  );
}

function CreateButton({
  busy,
  disabled,
  onPress,
}: {
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Button
      disabled={disabled}
      loading={busy}
      onPress={onPress}
      style={styles.fullWidth}
      testID="shared-chat-create"
    >
      {busy ? t("sharedChat.creating") : t("sharedChat.create")}
    </Button>
  );
}

/** The latest failure, else why this chat can't be shared while it isn't. */
function problemCode(
  failure: string | null,
  inspection: Inspection | null,
  live: boolean,
): string | null {
  if (failure) return failure;
  return live ? null : (inspection?.code ?? null);
}

/**
 * Mounted only while open, so the link shown once is dropped from memory when it closes.
 * Opening it creates nothing: a link exists only after the explicit, confirmed Create action.
 */
export function InviteSheet({ serverId, agentId, onClose }: InviteSheetProps) {
  const { t, i18n } = useTranslation();
  const { client, shares, now, error: listError } = useOwnerShares(serverId);
  const share = shareForChat(shares, agentId, now);
  const live = share !== null && share.state !== "ended";
  const actions = useShareActions(client, serverId, agentId, share);
  const { inspection, link, busy, ready } = actions;
  const viewOnlySupported = useHostFeature(serverId, "workspaceShareViewOnly");
  // Least access first: a computer that can enforce view only starts there.
  const [chosenMode, setMode] = useState<WorkspaceShareMode>("view");
  const [duration, setDuration] = useState<ShareDurationChoice>(DEFAULT_SHARE_DURATION);
  const mode: WorkspaceShareMode = viewOnlySupported ? chosenMode : "send";
  const createLink = useCallback(
    () => actions.create({ mode, duration }),
    [actions, mode, duration],
  );

  const header = useMemo(() => ({ title: t("sharedChat.title") }), [t]);
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <Button variant="outline" onPress={onClose} testID="shared-chat-done">
          {t("sharedChat.done")}
        </Button>
      </View>
    ),
    [onClose, t],
  );
  const problem = problemCode(actions.failure ?? listError, inspection, live);
  const blocked = busy || !ready || inspection === null || inspection.code !== null;

  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      desktopMaxWidth={520}
      testID="shared-chat-invite-sheet"
      footer={footer}
    >
      <View style={styles.content}>
        {live ? null : (
          <Choices
            mode={mode}
            duration={duration}
            viewOnlySupported={viewOnlySupported}
            onMode={setMode}
            onDuration={setDuration}
          />
        )}
        {live ? null : <Terms mode={mode} chatMode={inspection?.mode ?? null} />}
        <ShareProblem code={problem} />
        {link && live ? <LinkCard link={link} lanOnly={inspection?.lanOnly ?? false} /> : null}
        {share ? (
          <ShareCard
            share={share}
            locale={i18n.language}
            disabled={busy || !ready}
            onStop={actions.stop}
            onRenew={actions.renew}
          />
        ) : null}
        {!live ? <CreateButton busy={busy} disabled={blocked} onPress={createLink} /> : null}
      </View>
    </AdaptiveModalSheet>
  );
}

function ShareCard({
  share,
  locale,
  disabled,
  onStop,
  onRenew,
}: {
  share: WorkspaceShareSummary;
  locale: string;
  disabled: boolean;
  onStop: (share: WorkspaceShareSummary) => void;
  onRenew: (share: WorkspaceShareSummary) => void;
}) {
  const { t } = useTranslation();
  const stop = useCallback(() => onStop(share), [onStop, share]);
  const renew = useCallback(() => onRenew(share), [onRenew, share]);
  const live = share.state !== "ended";
  const time = formatShareTime(share.expiresAt, locale);
  return (
    <View style={[settingsStyles.card, styles.card]} testID="shared-chat-status">
      <View style={styles.cardHeader}>
        {live ? (
          <StatusBadge
            label={t(share.mode === "view" ? "sharedChat.modeTagView" : "sharedChat.modeTagSend")}
            variant="muted"
          />
        ) : null}
        <Text style={[styles.body, styles.bannerText]}>
          {live ? t("sharedChat.bannerLink", { time }) : t("sharedChat.ended")}
        </Text>
      </View>
      {live && share.participants.length === 0 ? (
        <Text style={styles.body}>{t("sharedChat.nobody", { time })}</Text>
      ) : null}
      {live ? <JoinedComputers names={share.participants} testID="shared-chat-joined" /> : null}
      {live ? (
        <View style={styles.actions}>
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onPress={renew}
            testID="shared-chat-renew"
          >
            {t("sharedChat.renewLink")}
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={disabled}
            onPress={stop}
            testID="shared-chat-stop"
          >
            {t("sharedChat.stop")}
          </Button>
        </View>
      ) : null}
    </View>
  );
}
