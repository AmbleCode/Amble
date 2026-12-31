// Reports inbox on Bots Home: feeds and their reports, stored on the person's own
// host. Reports are other programs' and people's words; reading marks nothing read
// until the report is opened. Adapted from the Inbox/Feeds screens in Hermes Conduit
// desktop (MIT, Copyright (c) 2026 Hermes Conduit), changed for Amble's host requests.
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import Inbox from "lucide-react-native/icons/inbox";
import Plus from "lucide-react-native/icons/plus";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import Trash2 from "lucide-react-native/icons/trash-2";
import type { BotReport, BotReportFeed } from "@getpaseo/protocol/bot-knowledge";
import { SettingsInfoTip } from "@/components/settings/headings/settings-info-tip";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { PressHighlight } from "@/components/ui/press-highlight";
import { StatusBadge } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ReplySpeechProvider } from "@/features/voice/reply-speech";
import { useAppVisible } from "@/hooks/use-app-visible";
import { hostDisplayName } from "@/hosts/host-display-name";
import { useHostRuntimeConnectionStatus, useHosts } from "@/runtime/host-runtime";
import type { Theme } from "@/styles/theme";
import { hubStyles } from "./bots-overview/hub-styles";
import {
  requestBotsKnowledge,
  supportsBotReportDelete,
  supportsBotsKnowledge,
} from "./host-capabilities";
import { confirmDialog } from "@/utils/confirm-dialog";
import { reportDays } from "./report-days";
import { ReportReadAloud } from "./report-read-aloud";

/** A Bot files a report without telling the app, so the open inbox asks again this often. */
export const REPORTS_REFRESH_MS = 30_000;

const ThemedInbox = withUnistyles(Inbox, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));
const ThemedSpinner = withUnistyles(LoadingSpinner, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));

/** The inbox's state: what the computer last said, and the changes the person asks of it. */
function useReportsInbox(hostId: string | null) {
  const { t } = useTranslation();
  const status = useHostRuntimeConnectionStatus(hostId ?? "");
  const connected = status === "online";
  // Until the first attempt ends, the computer is neither online nor known to be offline.
  const [tried, setTried] = useState(false);
  if (!tried && status !== "idle" && status !== "connecting") setTried(true);
  const visible = useAppVisible();
  const supported = connected && Boolean(hostId) && supportsBotsKnowledge(hostId!);
  const [feeds, setFeeds] = useState<BotReportFeed[]>([]);
  const [feedId, setFeedId] = useState<string | null>(null);
  /** Null until the computer has answered once. */
  const [reports, setReports] = useState<BotReport[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [naming, setNaming] = useState(false);
  const [readError, setReadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  // Only the newest request may write: a slow answer for another feed is dropped.
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!hostId || !supported) return;
    const ticket = ++latest.current;
    setBusy(true);
    try {
      const feedResult = await requestBotsKnowledge(hostId, { action: "report_feeds" });
      const list = await requestBotsKnowledge(hostId, {
        action: "report_list",
        ...(feedId ? { feedId } : {}),
        limit: 50,
      });
      if (ticket !== latest.current) return;
      if (feedResult.type !== "report-feeds" || list.type !== "reports") return;
      setFeeds(feedResult.feeds);
      setReports(list.reports);
      setReadError("");
    } catch {
      if (ticket === latest.current) {
        setReadError(t("The Reports inbox could not be read on this computer."));
      }
    } finally {
      if (ticket === latest.current) setBusy(false);
    }
  }, [feedId, hostId, supported, t]);

  useEffect(() => {
    if (!visible) return undefined;
    void load();
    const timer = setInterval(() => void load(), REPORTS_REFRESH_MS);
    return () => clearInterval(timer);
  }, [load, visible]);

  const refresh = useCallback(() => {
    setActionError("");
    void load();
  }, [load]);
  const pickFeed = useCallback((id: string | null) => {
    setFeedId((current) => {
      if (current !== id) setReports(null);
      return id;
    });
    setOpenId(null);
  }, []);
  const toggleReport = useCallback(
    async (report: BotReport) => {
      const opening = openId !== report.id;
      setOpenId(opening ? report.id : null);
      if (!opening || report.read || !hostId || !supported) return;
      setActionError("");
      try {
        const result = await requestBotsKnowledge(hostId, {
          action: "report_mark",
          reportId: report.id,
          read: true,
        });
        if (result.type !== "report") return;
        // A read already on its way would bring the old unread mark back.
        latest.current += 1;
        setBusy(false);
        setReports(
          (current) =>
            current?.map((row) => (row.id === report.id ? { ...row, read: true } : row)) ?? null,
        );
        setFeeds((current) =>
          current.map((feed) =>
            feed.id === report.feedId ? { ...feed, unread: Math.max(0, feed.unread - 1) } : feed,
          ),
        );
      } catch {
        setActionError(t("That report could not be marked read."));
      }
    },
    [hostId, openId, supported, t],
  );
  const canDelete = supported && supportsBotReportDelete(hostId!);
  const deleteReport = useCallback(
    async (report: BotReport) => {
      if (!hostId || !canDelete) return;
      const confirmed = await confirmDialog({
        title: t("Delete this report?"),
        message: report.title,
        confirmLabel: t("Delete report"),
        cancelLabel: t("Cancel"),
        destructive: true,
      });
      if (!confirmed) return;
      setActionError("");
      try {
        const result = await requestBotsKnowledge(hostId, {
          action: "report_delete",
          reportId: report.id,
        });
        if (result.type !== "report-feed") return;
        // A read already on its way would bring the report back.
        latest.current += 1;
        setBusy(false);
        setOpenId(null);
        setReports((current) => current?.filter((row) => row.id !== report.id) ?? null);
        setFeeds((current) =>
          current.map((feed) => (feed.id === result.feed.id ? result.feed : feed)),
        );
      } catch {
        setActionError(`${t("That report could not be deleted.")} (BOT_REPORTS_DELETE_FAILED)`);
      }
    },
    [canDelete, hostId, t],
  );
  const markAll = useCallback(async () => {
    if (!hostId || !supported || !feedId) return;
    setActionError("");
    try {
      const result = await requestBotsKnowledge(hostId, {
        action: "report_mark_all_read",
        feedId,
      });
      if (result.type !== "report-feed") return;
      latest.current += 1;
      setBusy(false);
      setFeeds((current) => current.map((feed) => (feed.id === feedId ? result.feed : feed)));
      setReports((current) => current?.map((row) => ({ ...row, read: true })) ?? null);
    } catch {
      setActionError(t("That feed could not be marked read."));
    }
  }, [feedId, hostId, supported, t]);
  const closeNewFeed = useCallback(() => {
    setNaming(false);
    setName("");
  }, []);
  const toggleNewFeed = useCallback(() => {
    setNaming((current) => !current);
    setName("");
  }, []);
  const createFeed = useCallback(async () => {
    const trimmed = name.trim();
    if (!hostId || !supported || !trimmed) return;
    setActionError("");
    try {
      const result = await requestBotsKnowledge(hostId, {
        action: "report_create_feed",
        name: trimmed,
      });
      if (result.type !== "report-feed") return;
      setFeeds((current) =>
        current.some((feed) => feed.id === result.feed.id) ? current : [...current, result.feed],
      );
      closeNewFeed();
      pickFeed(result.feed.id);
    } catch {
      setActionError(t("That feed could not be created."));
    }
  }, [closeNewFeed, hostId, name, pickFeed, supported, t]);
  const submitFeed = useCallback(() => void createFeed(), [createFeed]);

  return {
    connected,
    tried,
    supported,
    feeds,
    feedId,
    reports,
    openId,
    name,
    naming,
    busy,
    error: actionError || readError,
    setName,
    refresh,
    pickFeed,
    toggleReport,
    deleteReport: canDelete ? deleteReport : undefined,
    markAll,
    toggleNewFeed,
    closeNewFeed,
    submitFeed,
  };
}
type Inbox = ReturnType<typeof useReportsInbox>;

/** Callers key this by `hostId`, so one computer's reports are never shown for another. */
export function ReportsInbox({ hostId }: { hostId: string | null }) {
  const { t } = useTranslation();
  const inbox = useReportsInbox(hostId);
  const { connected, tried, supported, feeds, feedId, error, pickFeed } = inbox;
  const host = useHosts().find((entry) => entry.serverId === hostId);
  // No computer, or one that answers and has no Reports inbox: no section at all.
  if (!hostId || !tried || (connected && !supported)) return null;
  return (
    <View style={hubStyles.section} testID="reports-inbox">
      <Header inbox={inbox} />
      {inbox.naming && supported ? <NewFeed inbox={inbox} /> : null}
      {feeds.length > 0 ? (
        <View style={styles.filters}>
          <FeedFilter
            id={null}
            label={t("All")}
            current={feedId}
            pick={pickFeed}
            disabled={!connected}
          />
          {feeds.map((feed) => (
            <FeedFilter
              key={feed.id}
              id={feed.id}
              label={feed.unread > 0 ? `${feed.name} (${feed.unread})` : feed.name}
              current={feedId}
              pick={pickFeed}
              disabled={!connected}
            />
          ))}
        </View>
      ) : null}
      {!connected ? (
        <Text style={hubStyles.factsWarning} testID="reports-offline">
          {t("{{computer}} is offline. Reconnect it to see new reports.", {
            computer: host ? hostDisplayName(host) : hostId,
          })}
        </Text>
      ) : null}
      {error && connected ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <ReplySpeechProvider autoRead={false} serverId={hostId}>
        <Reports inbox={inbox} />
      </ReplySpeechProvider>
    </View>
  );
}

function Header({ inbox }: { inbox: Inbox }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const { supported, feeds, feedId, busy, markAll, refresh, toggleNewFeed } = inbox;
  const unread = feeds.reduce((sum, feed) => sum + feed.unread, 0);
  const selected = feeds.find((feed) => feed.id === feedId);
  const touch = compact ? hubStyles.touch : undefined;
  return (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <Text style={hubStyles.sectionTitle} accessibilityRole="header">
          {t("Reports inbox")}
        </Text>
        <SettingsInfoTip
          title={t("Reports inbox")}
          info={t(
            "Keeps the results your Bots and schedules file, such as backup results or daily briefs. To use it, make a feed, then ask a Bot to post its reports to that feed, once or on a schedule. Open a report to read it and mark it read.",
          )}
          testID="reports-inbox-info"
        />
        {unread > 0 ? (
          <Text style={hubStyles.sectionCount} testID="reports-unread">
            {t("{{count}} unread", { count: unread })}
          </Text>
        ) : null}
      </View>
      {supported ? (
        <View style={styles.actions}>
          {selected && selected.unread > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              style={touch}
              onPress={() => void markAll()}
              testID="reports-mark-all"
            >
              {t("Mark all read")}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            style={touch}
            leftIcon={RefreshCw}
            disabled={busy}
            onPress={refresh}
            accessibilityLabel={t("Refresh reports")}
            testID="reports-refresh"
          />
          <Button
            size="sm"
            variant="ghost"
            style={touch}
            leftIcon={Plus}
            onPress={toggleNewFeed}
            testID="reports-new-feed"
          >
            {t("New feed")}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function NewFeed({ inbox }: { inbox: Inbox }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const { name, setName, submitFeed, closeNewFeed } = inbox;
  const touch = compact ? hubStyles.touch : undefined;
  return (
    <View style={styles.newFeed}>
      <View style={styles.newFeedInput}>
        <FormTextInput
          size="sm"
          autoFocus
          onChangeText={setName}
          onSubmitEditing={submitFeed}
          maxLength={60}
          placeholder={t("New feed name")}
          accessibilityLabel={t("New feed name")}
          testID="reports-new-feed-name"
        />
      </View>
      <Button
        size="sm"
        variant="outline"
        style={touch}
        disabled={!name.trim()}
        onPress={submitFeed}
        testID="reports-create-feed"
      >
        {t("Create")}
      </Button>
      <Button size="sm" variant="ghost" style={touch} onPress={closeNewFeed}>
        {t("Cancel")}
      </Button>
    </View>
  );
}

function Reports({ inbox }: { inbox: Inbox }) {
  const { t } = useTranslation();
  const { supported, feeds, reports, openId, busy, toggleReport, deleteReport } = inbox;
  const days = reportDays(reports ?? [], Date.now());
  return (
    <>
      {days.map((day) => (
        <View key={day.key} style={styles.day}>
          <Text style={hubStyles.facts} accessibilityRole="header" testID="report-day">
            {day.relative
              ? t(day.relative)
              : new Date(day.at).toLocaleDateString(undefined, { dateStyle: "medium" })}
          </Text>
          <View style={hubStyles.needsCard}>
            {day.reports.map((report, index) => (
              <View key={report.id} style={index > 0 ? hubStyles.needsDivider : undefined}>
                <ReportRow
                  report={report}
                  open={openId === report.id}
                  toggle={toggleReport}
                  remove={deleteReport}
                />
              </View>
            ))}
          </View>
        </View>
      ))}
      {reports?.length === 0 ? (
        <View style={hubStyles.clear} testID="reports-empty">
          <ThemedInbox size={22} />
          <View style={hubStyles.clearText}>
            <Text style={styles.name}>{t("No reports yet.")}</Text>
            <Text style={hubStyles.facts}>
              {feeds.length === 0
                ? t("Make a feed, then ask a Bot to post its reports to it.")
                : t("Reports your Bots post to a feed appear here.")}
            </Text>
          </View>
        </View>
      ) : null}
      {reports === null && busy && supported ? (
        <View style={styles.loading} testID="reports-loading">
          <ThemedSpinner size="small" />
        </View>
      ) : null}
    </>
  );
}

function FeedFilter({
  id,
  label,
  current,
  pick,
  disabled,
}: {
  id: string | null;
  label: string;
  current: string | null;
  pick(id: string | null): void;
  /** Offline, another feed could not be read, so what was read stays. */
  disabled: boolean;
}) {
  const compact = useIsCompactFormFactor();
  const selected = current === id;
  const press = useCallback(() => pick(id), [id, pick]);
  return (
    <Button
      size="sm"
      variant={selected ? "secondary" : "ghost"}
      style={compact ? hubStyles.touch : undefined}
      onPress={press}
      disabled={disabled}
      accessibilityState={selected ? SELECTED : NOT_SELECTED}
      testID={id ? `reports-feed-${id}` : "reports-feed-all"}
    >
      {label}
    </Button>
  );
}
const SELECTED = { selected: true };
const NOT_SELECTED = { selected: false };

function ReportRow({
  report,
  open,
  toggle,
  remove,
}: {
  report: BotReport;
  open: boolean;
  toggle(report: BotReport): void;
  /** Absent when the computer cannot delete a report. */
  remove?(report: BotReport): void;
}) {
  const { t } = useTranslation();
  const press = useCallback(() => toggle(report), [report, toggle]);
  const pressDelete = useCallback(() => remove?.(report), [remove, report]);
  const style = useCallback(
    ({ pressed }: PressableStateCallbackType) => [styles.row, pressed && styles.pressed],
    [],
  );
  return (
    <View testID={`report-${report.id}`}>
      <PressHighlight
        accessibilityRole="button"
        accessibilityState={open ? EXPANDED : COLLAPSED}
        onPress={press}
        style={style}
        testID={`report-open-${report.id}`}
      >
        <View
          style={[styles.dot, !report.read && styles.dotUnread]}
          testID={report.read ? undefined : `report-unread-${report.id}`}
        />
        <View style={styles.text}>
          <Text
            style={[styles.name, report.read && styles.nameRead]}
            numberOfLines={open ? undefined : 2}
          >
            {report.title}
          </Text>
          <Text style={hubStyles.facts} numberOfLines={1}>
            {report.feedName} ·{" "}
            {new Date(report.createdAt).toLocaleString(undefined, {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </Text>
        </View>
        {report.severity === "info" ? null : (
          <StatusBadge
            label={t(report.severity === "critical" ? "Critical" : "Warning")}
            variant={report.severity === "critical" ? "error" : "warning"}
          />
        )}
      </PressHighlight>
      {open && report.body ? (
        <Text selectable style={styles.body} testID={`report-body-${report.id}`}>
          {report.body}
        </Text>
      ) : null}
      {open ? (
        <View style={styles.reportActions}>
          <ReportReadAloud report={report} />
          {remove ? (
            <Button
              size="sm"
              variant="ghost"
              leftIcon={Trash2}
              onPress={pressDelete}
              testID={`report-delete-${report.id}`}
            >
              {t("Delete report")}
            </Button>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
const EXPANDED = { expanded: true };
const COLLAPSED = { expanded: false };

const styles = StyleSheet.create((theme) => ({
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    marginLeft: "auto",
  },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[1] },
  newFeed: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  newFeedInput: { flex: 1, minWidth: 0 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    minHeight: 56,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[3],
  },
  pressed: { backgroundColor: theme.colors.surface2 },
  text: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  nameRead: { fontWeight: theme.fontWeight.normal },
  body: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    paddingLeft: theme.spacing[3] + theme.spacing[2] + theme.spacing[3],
    paddingRight: theme.spacing[3],
    paddingBottom: theme.spacing[3],
  },
  day: { gap: theme.spacing[1] },
  reportActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[3],
    paddingBottom: theme.spacing[2],
  },
  dot: {
    width: theme.spacing[2],
    height: theme.spacing[2],
    borderRadius: theme.borderRadius.full,
    backgroundColor: "transparent",
  },
  dotUnread: { backgroundColor: theme.colors.accent },
  loading: { alignItems: "center", paddingVertical: theme.spacing[4] },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
}));
