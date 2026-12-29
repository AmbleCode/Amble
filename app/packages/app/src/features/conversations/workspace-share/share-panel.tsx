import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { router, type Href } from "expo-router";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Eye from "lucide-react-native/icons/eye";
import Link2 from "lucide-react-native/icons/link-2";
import Lock from "lucide-react-native/icons/lock";
import MessageSquare from "lucide-react-native/icons/message-square";
import Settings from "lucide-react-native/icons/settings";
import X from "lucide-react-native/icons/x";
import type { LucideIcon } from "lucide-react-native";
import type { WorkspaceShareMode, WorkspaceShareSummary } from "@getpaseo/protocol/workspace-share";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { ChoiceCard } from "@/components/ui/choice-card";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { PressHighlight } from "@/components/ui/press-highlight";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/contexts/toast-context";
import { useTeamShare } from "@/features/account-billing/organizations/share-entry";
import { useHostFeature } from "@/runtime/host-features";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import {
  DEFAULT_SHARE_DURATION,
  SHARE_DURATION_CHOICES,
  formatShareTime,
  modeSkipsApproval,
  shareForChat,
  shareReason,
  shareTerms,
  type ShareDurationChoice,
} from "./model";
import { useShareActions, type Inspection } from "./share-actions";
import { useOwnerShares } from "./use-owner-shares";

const Glyph = withUnistyles(function GlyphView({
  icon: Icon,
  size = 16,
  color,
}: {
  icon: LucideIcon;
  size?: number;
  color?: string;
}) {
  return <Icon size={size} color={color} strokeWidth={1.75} />;
}, mutedIconColorMapping);

export interface SharePanelProps {
  serverId: string;
  agentId: string;
  /** Names this computer in the owner row. Omitted where the screen does not know it. */
  hostName?: string;
  /** Shows the panel's own title row with a close button, for a popover with no header. */
  onClose?: () => void;
  /** Opens apps, builds and exports. Omitted where this workspace has none to share. */
  onOpenContent?: () => void;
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

function Avatar({ label, owner = false }: { label: string; owner?: boolean }) {
  const initial = Array.from(label.trim())[0]?.toUpperCase() ?? "?";
  return (
    <View style={[styles.avatar, owner && styles.avatarOwner]}>
      <Text style={[styles.avatarText, owner && styles.avatarOwnerText]}>{initial}</Text>
    </View>
  );
}

function PersonRow({
  name,
  suffix,
  trailing,
  owner = false,
  testID,
}: {
  name: string;
  suffix?: string;
  trailing: string;
  owner?: boolean;
  testID?: string;
}) {
  return (
    <View style={styles.row} testID={testID}>
      <Avatar label={name} owner={owner} />
      <Text style={styles.rowName} numberOfLines={1}>
        {name}
        {suffix ? <Text style={styles.rowSuffix}>{` ${suffix}`}</Text> : null}
      </Text>
      <Text style={styles.trailing}>{trailing}</Text>
    </View>
  );
}

function LinkRow({ link }: { link: string }) {
  return (
    <View style={styles.linkField}>
      <Glyph icon={Link2} size={14} />
      <Text
        selectable
        numberOfLines={1}
        ellipsizeMode="middle"
        style={styles.linkText}
        testID="shared-chat-invitation"
      >
        {link}
      </Text>
    </View>
  );
}

function ChoiceRows({
  mode,
  viewOnlySupported,
  onMode,
}: {
  mode: WorkspaceShareMode;
  viewOnlySupported: boolean;
  onMode: (mode: WorkspaceShareMode) => void;
}) {
  const { t } = useTranslation();
  const chooseView = useCallback(() => onMode("view"), [onMode]);
  const chooseSend = useCallback(() => onMode("send"), [onMode]);
  return (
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
      {viewOnlySupported ? null : (
        <Text style={styles.hint} testID="shared-chat-view-only-unsupported">
          {t("sharedChat.viewOnlyOlder")}
        </Text>
      )}
    </View>
  );
}

function Terms({ mode }: { mode: WorkspaceShareMode }) {
  const { t } = useTranslation();
  const terms = shareTerms(mode);
  return (
    <View style={styles.terms}>
      <View style={styles.termsList} testID="shared-chat-terms">
        {[...terms.can, ...terms.cannot].map((key) => (
          <Text key={key} style={styles.hint} testID={`shared-chat-term-${key}`}>
            {"\u2022 "}
            {t(`sharedChat.${key}`)}
          </Text>
        ))}
        <Text style={styles.hint}>{t("sharedChat.limitsLine")}</Text>
      </View>
    </View>
  );
}

function NavRow({
  title,
  hint,
  onPress,
  testID,
}: {
  title: string;
  hint: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      highlightStyle={styles.pressed}
      style={styles.navRow}
      testID={testID}
    >
      <View style={styles.fill}>
        <Text style={styles.navTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.hint} numberOfLines={1}>
          {hint}
        </Text>
      </View>
      <Glyph icon={ChevronRight} size={14} />
    </PressHighlight>
  );
}

type Actions = ReturnType<typeof useShareActions>;

/** Everything the panel shows, read once so the sections below stay small. */
function useSharePanel(serverId: string, agentId: string, onClose?: () => void) {
  const { t } = useTranslation();
  const toast = useToast();
  const { client, shares, now, error: listError } = useOwnerShares(serverId);
  const share = shareForChat(shares, agentId, now);
  const live = share !== null && share.state !== "ended";
  const actions = useShareActions(client, serverId, agentId, share);
  const viewOnlySupported = useHostFeature(serverId, "workspaceShareViewOnly");
  // Least access first: a computer that can enforce view only starts there.
  const [chosenMode, setMode] = useState<WorkspaceShareMode>("view");
  const [duration, setDuration] = useState<ShareDurationChoice>(DEFAULT_SHARE_DURATION);
  const mode: WorkspaceShareMode = viewOnlySupported ? chosenMode : "send";
  const { link, inspection } = actions;
  const create = useCallback(() => actions.create({ mode, duration }), [actions, mode, duration]);
  const copy = useCallback(async () => {
    if (!link) return;
    try {
      await Clipboard.setStringAsync(link);
      toast.copied(t("sharedChat.copied"));
    } catch {
      toast.error(t("sharedChat.failed", { code: "WORKSPACE_SHARE_UNAVAILABLE" }));
    }
  }, [link, t, toast]);
  const openSettings = useCallback(() => {
    onClose?.();
    router.push(buildSettingsHostSectionRoute(serverId, "daemon") as Href);
  }, [onClose, serverId]);
  const openJoined = useCallback(() => {
    onClose?.();
    router.push("/shared-chat" as Href);
  }, [onClose]);
  const code = problemCode(actions.failure ?? listError, inspection, live);
  return {
    share,
    live,
    now,
    actions,
    mode,
    shownMode: share ? (share.mode ?? "send") : mode,
    duration,
    viewOnlySupported,
    setMode,
    setDuration,
    create,
    copy,
    openSettings,
    openJoined,
    reason: code ? shareReason(code) : null,
    blocked: actions.busy || !actions.ready || inspection === null || inspection.code !== null,
  };
}

type PanelState = ReturnType<typeof useSharePanel>;

function Heading({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.titleRow}>
      <View style={styles.fill}>
        <Text style={styles.title} accessibilityRole="header">
          {t("sharedChat.title")}
        </Text>
        <Text style={styles.subtitle}>{t("sharedChat.panelSubtitle")}</Text>
      </View>
      <Button
        variant="ghost"
        size="sm"
        leftIcon={X}
        accessibilityLabel={t("common.actions.close")}
        onPress={onClose}
        testID="shared-chat-close"
      />
    </View>
  );
}

/** The invite row: the lifetime to choose, then the link itself with its Copy button. */
function InviteSection({ panel }: { panel: PanelState }) {
  const { t } = useTranslation();
  const { link } = panel.actions;
  const options = useMemo(
    () =>
      SHARE_DURATION_CHOICES.map((choice) => ({
        value: choice.value,
        label: t(`sharedChat.${choice.label}`),
        testID: `shared-chat-duration-${choice.value}`,
      })),
    [t],
  );
  if (!panel.live) {
    return (
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{t("sharedChat.durationLabel")}</Text>
        <SegmentedControl
          options={options}
          value={panel.duration}
          onValueChange={panel.setDuration}
          variant="grouped"
          fill
          testID="shared-chat-duration"
        />
      </View>
    );
  }
  if (!link) {
    return (
      <Text style={styles.hint} testID="shared-chat-link-once">
        {t("sharedChat.linkOnce")}
      </Text>
    );
  }
  return (
    <View style={styles.inviteRow}>
      <LinkRow link={link} />
      <Button
        variant="outline"
        size="sm"
        leftIcon={Link2}
        onPress={panel.copy}
        testID="shared-chat-copy-inline"
      >
        {t("sharedChat.copy")}
      </Button>
    </View>
  );
}

function LevelRow({
  panel,
  open,
  onToggle,
}: {
  panel: PanelState;
  open: boolean;
  onToggle: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { share, live } = panel;
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityState={{ expanded: open, disabled: live }}
      disabled={live}
      onPress={onToggle}
      highlightStyle={styles.pressed}
      style={styles.accessRow}
      testID="shared-chat-access-row"
    >
      <View style={styles.accessIcon}>
        <Glyph icon={Lock} size={16} />
      </View>
      <View style={styles.fill}>
        <Text style={styles.navTitle} numberOfLines={1}>
          {t("sharedChat.accessLink")}
        </Text>
        {share && live ? (
          <Text style={styles.hint} numberOfLines={1}>
            {t("sharedChat.endsAt", { time: formatShareTime(share.expiresAt, i18n.language) })}
          </Text>
        ) : null}
      </View>
      <Text style={styles.trailing} testID="shared-chat-level">
        {t(panel.shownMode === "view" ? "sharedChat.modeTagView" : "sharedChat.modeTagSend")}
      </Text>
      {live ? null : <Glyph icon={open ? ChevronDown : ChevronRight} size={14} />}
    </PressHighlight>
  );
}

function ShareButtons({ share, actions }: { share: WorkspaceShareSummary; actions: Actions }) {
  const { t } = useTranslation();
  const off = actions.busy || !actions.ready;
  const renew = useCallback(() => actions.renew(share), [actions, share]);
  const stop = useCallback(() => actions.stop(share), [actions, share]);
  return (
    <View style={styles.actions}>
      <Button size="sm" variant="outline" disabled={off} onPress={renew} testID="shared-chat-renew">
        {t("sharedChat.renewLink")}
      </Button>
      <Button
        size="sm"
        variant="destructive"
        disabled={off}
        onPress={stop}
        testID="shared-chat-stop"
      >
        {t("sharedChat.stop")}
      </Button>
    </View>
  );
}

/** Who has access: the link's level, the owner, then everyone connected. */
function AccessSection({ panel, hostName }: { panel: PanelState; hostName?: string }) {
  const { t, i18n } = useTranslation();
  const [levelOpen, setLevelOpen] = useState(false);
  const toggle = useCallback(() => setLevelOpen((open) => !open), []);
  const { share, live } = panel;
  const guests = share && live ? Array.from(new Set(share.participants)) : [];
  const named = hostName?.trim();
  const levelLabel = t(
    panel.shownMode === "view" ? "sharedChat.modeTagView" : "sharedChat.modeTagSend",
  );
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>{t("sharedChat.whoHasAccess")}</Text>
      <LevelRow panel={panel} open={levelOpen} onToggle={toggle} />
      {levelOpen && !live ? (
        <ChoiceRows
          mode={panel.mode}
          viewOnlySupported={panel.viewOnlySupported}
          onMode={panel.setMode}
        />
      ) : null}
      <PersonRow
        name={named || t("sharedChat.you")}
        suffix={named ? t("sharedChat.youSuffix") : undefined}
        trailing={t("sharedChat.owner")}
        owner
        testID="shared-chat-owner"
      />
      {guests.map((name) => (
        <PersonRow key={name} name={name} trailing={levelLabel} testID="shared-chat-guest" />
      ))}
      {share && live && guests.length === 0 ? (
        <Text style={styles.hint} testID="shared-chat-nobody">
          {t("sharedChat.nobody", { time: formatShareTime(share.expiresAt, i18n.language) })}
        </Text>
      ) : null}
      {share && live ? <ShareButtons share={share} actions={panel.actions} /> : null}
      {share && !live ? (
        <Text style={styles.hint} testID="shared-chat-ended">
          {t("sharedChat.ended")}
        </Text>
      ) : null}
    </View>
  );
}

/** What the link allows, in one sentence, with the full list a tap away. */
function NoticeSection({ panel }: { panel: PanelState }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const chatMode = panel.actions.inspection?.mode;
  const skipsApproval = panel.shownMode === "send" && modeSkipsApproval(chatMode);
  return (
    <View style={styles.notice} testID="shared-chat-warning">
      <Text style={styles.hint}>
        {t("sharedChat.panelNotice")}{" "}
        <Text
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          style={styles.noticeLink}
          onPress={toggle}
          testID="shared-chat-terms-toggle"
        >
          {t("sharedChat.panelNoticeLink")}
        </Text>
      </Text>
      {skipsApproval ? (
        <View testID="shared-chat-mode">
          <StatusBadge label={t("sharedChat.modeBadge", { mode: chatMode })} variant="warning" />
        </View>
      ) : null}
      {open ? <Terms mode={panel.shownMode} /> : null}
    </View>
  );
}

function PanelFooter({ panel }: { panel: PanelState }) {
  const { t } = useTranslation();
  const { actions } = panel;
  return (
    <View style={styles.footer}>
      <Button
        variant="ghost"
        size="sm"
        leftIcon={Settings}
        accessibilityLabel={t("sharedChat.settings")}
        onPress={panel.openSettings}
        testID="shared-chat-settings"
      />
      {panel.live ? (
        <Button
          variant="default"
          shape="round"
          leftIcon={Link2}
          disabled={!actions.link}
          onPress={panel.copy}
          testID="shared-chat-copy"
        >
          {t("sharedChat.copy")}
        </Button>
      ) : (
        <Button
          variant="default"
          shape="round"
          leftIcon={Link2}
          disabled={panel.blocked}
          loading={actions.busy}
          onPress={panel.create}
          testID="shared-chat-create"
        >
          {actions.busy ? t("sharedChat.creating") : t("sharedChat.create")}
        </Button>
      )}
    </View>
  );
}

/**
 * Sharing one chat, in one place: what a link lets people do, who has it, and the link itself.
 * Mounted only while open, so a link shown once is dropped from memory when it closes. Opening it
 * creates nothing: a link exists only after the explicit Create link action.
 */
export function SharePanel({
  serverId,
  agentId,
  hostName,
  onClose,
  onOpenContent,
}: SharePanelProps) {
  const { t } = useTranslation();
  const panel = useSharePanel(serverId, agentId, onClose);
  const reason = panel.reason;
  const openTeam = useTeamShare(serverId, agentId, onClose);
  return (
    <View style={styles.panel} testID="shared-chat-panel">
      {onClose ? <Heading onClose={onClose} /> : null}
      <InviteSection panel={panel} />
      <AccessSection panel={panel} hostName={hostName} />
      {reason ? (
        <Text style={styles.error} accessibilityRole="alert" testID="shared-chat-error">
          {t(`sharedChat.${reason.key}`, { code: reason.code })}
        </Text>
      ) : null}
      <NoticeSection panel={panel} />
      <View style={styles.more}>
        {openTeam ? (
          <NavRow
            title={t("sharedChat.teamRow")}
            hint={t("sharedChat.teamRowHint")}
            onPress={openTeam}
            testID="shared-chat-open-team"
          />
        ) : null}
        {onOpenContent ? (
          <NavRow
            title={t("sharedChat.contentRow")}
            hint={t("sharedChat.contentRowHint")}
            onPress={onOpenContent}
            testID="shared-chat-open-content"
          />
        ) : null}
        <NavRow
          title={t("sharedChat.joinedRow")}
          hint={t("sharedChat.joinedRowHint")}
          onPress={panel.openJoined}
          testID="shared-chat-open-joined"
        />
      </View>
      <PanelFooter panel={panel} />
    </View>
  );
}

const AVATAR = 32;

const styles = StyleSheet.create((theme) => ({
  panel: { gap: theme.spacing[4], padding: theme.spacing[4] },
  fill: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[2] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
  },
  subtitle: {
    marginTop: theme.spacing[1],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  section: { gap: theme.spacing[2] },
  sectionLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  inviteRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  linkField: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 36,
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
  },
  linkText: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
  accessRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    minHeight: 48,
    marginHorizontal: -theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
  },
  accessIcon: {
    width: AVATAR,
    height: AVATAR,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
  },
  choices: { gap: theme.spacing[2] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    minHeight: 44,
  },
  rowName: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  rowSuffix: { color: theme.colors.foregroundMuted, fontWeight: theme.fontWeight.normal },
  trailing: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface3,
  },
  avatarOwner: { backgroundColor: theme.colors.accent },
  avatarText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  avatarOwnerText: { color: theme.colors.accentForeground },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  notice: { gap: theme.spacing[2] },
  noticeLink: { color: theme.colors.accent, textDecorationLine: "underline" },
  terms: { gap: theme.spacing[2] },
  termsList: { gap: theme.spacing[2] },
  more: {
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    paddingTop: theme.spacing[2],
  },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    minHeight: 48,
    marginHorizontal: -theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
  },
  pressed: { backgroundColor: theme.colors.interactionHighlight },
  navTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
}));
