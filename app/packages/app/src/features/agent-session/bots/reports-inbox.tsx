// Reports inbox on Bots Home: feeds and their reports, stored on the person's own
// host. Reports are other programs' and people's words; reading marks nothing read
// until the report is opened. Adapted from the Inbox/Feeds screens in Hermes Conduit
// desktop (MIT, Copyright (c) 2026 Hermes Conduit), changed for Amble's host requests.
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import type { BotReport, BotReportFeed } from "@getpaseo/protocol/bot-knowledge";
import { SettingsInfoTip } from "@/components/settings/headings/settings-info-tip";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { requestBotsKnowledge, supportsBotsKnowledge } from "./host-capabilities";

export function ReportsInbox({ hostId }: { hostId: string | null }) {
  const { t } = useTranslation();
  const [feeds, setFeeds] = useState<BotReportFeed[]>([]);
  const [feedId, setFeedId] = useState<string | null>(null);
  const [reports, setReports] = useState<BotReport[]>([]);
  const [open, setOpen] = useState<BotReport | null>(null);
  const [unread, setUnread] = useState(0);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const supported = Boolean(hostId) && supportsBotsKnowledge(hostId!);

  const load = useCallback(
    async (nextFeedId: string | null = feedId) => {
      if (!hostId || !supported) return;
      setBusy(true);
      setError("");
      try {
        const feedResult = await requestBotsKnowledge(hostId, { action: "report_feeds" });
        if (feedResult.type !== "report-feeds") return;
        setFeeds(feedResult.feeds);
        const list = await requestBotsKnowledge(hostId, {
          action: "report_list",
          ...(nextFeedId ? { feedId: nextFeedId } : {}),
          limit: 50,
        });
        if (list.type === "reports") {
          setReports(list.reports);
          setUnread(list.unread);
        }
      } catch {
        setError(t("The Reports inbox could not be read on this computer."));
      } finally {
        setBusy(false);
      }
    },
    [feedId, hostId, supported, t],
  );
  useEffect(() => {
    void load(feedId);
  }, [feedId, hostId, supported]); // eslint-disable-line react-hooks/exhaustive-deps

  const closeReport = useCallback(() => setOpen(null), []);
  const pickFeed = useCallback((id: string | null) => {
    setFeedId(id);
    setOpen(null);
  }, []);
  const openReport = useCallback(
    async (report: BotReport) => {
      if (!hostId || !supported) return;
      setOpen(report);
      if (report.read) return;
      try {
        const result = await requestBotsKnowledge(hostId, {
          action: "report_mark",
          reportId: report.id,
          read: true,
        });
        if (result.type === "report") {
          setReports((current) =>
            current.map((row) => (row.id === report.id ? { ...row, read: true } : row)),
          );
          setUnread((count) => Math.max(0, count - 1));
          setFeeds((current) =>
            current.map((feed) =>
              feed.id === report.feedId ? { ...feed, unread: Math.max(0, feed.unread - 1) } : feed,
            ),
          );
        }
      } catch {
        setError(t("That report could not be marked read."));
      }
    },
    [hostId, supported, t],
  );
  const markAll = useCallback(async () => {
    if (!hostId || !supported || !feedId) return;
    try {
      const result = await requestBotsKnowledge(hostId, {
        action: "report_mark_all_read",
        feedId,
      });
      if (result.type !== "report-feed") return;
      setFeeds((current) => current.map((feed) => (feed.id === feedId ? result.feed : feed)));
      setReports((current) => current.map((row) => ({ ...row, read: true })));
      setUnread((count) => Math.max(0, count - result.feed.unread));
    } catch {
      setError(t("That feed could not be marked read."));
    }
  }, [feedId, hostId, supported, t]);
  const createFeed = useCallback(async () => {
    const trimmed = name.trim();
    if (!hostId || !supported || !trimmed) return;
    try {
      const result = await requestBotsKnowledge(hostId, {
        action: "report_create_feed",
        name: trimmed,
      });
      if (result.type !== "report-feed") return;
      setFeeds((current) =>
        current.some((feed) => feed.id === result.feed.id) ? current : [...current, result.feed],
      );
      setName("");
      setFeedId(result.feed.id);
    } catch {
      setError(t("That feed could not be created."));
    }
  }, [hostId, name, supported, t]);

  if (!hostId || !supported) return null;
  const severityLabel = (severity: BotReport["severity"]) =>
    t(severity === "critical" ? "Critical" : severity === "warning" ? "Warning" : "Info");
  return (
    <View style={styles.card} testID="reports-inbox">
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.title} accessibilityRole="header">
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
            <View style={styles.badge} testID="reports-unread">
              <Text style={styles.badgeText}>{t("{{count}} unread", { count: unread })}</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.titleRow}>
          {feedId && unread > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              onPress={() => void markAll()}
              testID="reports-mark-all"
            >
              {t("Mark all read")}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            leftIcon={RefreshCw}
            disabled={busy}
            onPress={() => void load()}
            accessibilityLabel={t("Refresh reports")}
            testID="reports-refresh"
          />
        </View>
      </View>
      <Text style={styles.hint}>{t("Reports filed by schedules and Bots on this computer.")}</Text>
      <View style={styles.row}>
        <Button
          size="sm"
          variant={feedId === null ? "default" : "outline"}
          onPress={() => pickFeed(null)}
          accessibilityState={{ selected: feedId === null }}
        >
          {t("All")}
        </Button>
        {feeds.map((feed) => (
          <Button
            key={feed.id}
            size="sm"
            variant={feedId === feed.id ? "default" : "outline"}
            onPress={() => pickFeed(feed.id)}
            accessibilityState={{ selected: feedId === feed.id }}
            testID={`reports-feed-${feed.id}`}
          >
            {feed.unread > 0 ? `${feed.name} (${feed.unread})` : feed.name}
          </Button>
        ))}
      </View>
      <View style={styles.newFeed}>
        <View style={styles.newFeedInput}>
          <FormTextInput
            size="sm"
            initialValue={name}
            onChangeText={setName}
            maxLength={60}
            placeholder={t("New feed name")}
            accessibilityLabel={t("New feed name")}
            testID="reports-new-feed-name"
          />
        </View>
        <Button
          size="sm"
          variant="outline"
          disabled={!name.trim()}
          onPress={() => void createFeed()}
          testID="reports-new-feed"
        >
          {t("New feed")}
        </Button>
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {reports.length === 0 ? (
        <View style={styles.empty} testID="reports-empty">
          <Text style={styles.emptyTitle}>{t("No reports yet.")}</Text>
          <Text style={styles.hint}>
            {feeds.length === 0
              ? t("Make a feed, then ask a Bot to post its reports to it.")
              : t("Reports your Bots post to a feed appear here.")}
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {reports.map((report) => {
            const expanded = open?.id === report.id;
            return (
              <View key={report.id} style={styles.report} testID={`report-${report.id}`}>
                <View style={styles.reportHead}>
                  <View style={[styles.dot, !report.read && styles.dotUnread]} />
                  <View style={styles.reportText}>
                    <Text
                      style={[styles.reportTitle, report.read && styles.reportTitleRead]}
                      numberOfLines={expanded ? undefined : 2}
                    >
                      {report.title}
                    </Text>
                    <Text style={styles.hint}>
                      {report.feedName} · {new Date(report.createdAt).toLocaleString()} ·{" "}
                      {severityLabel(report.severity)}
                    </Text>
                  </View>
                  <Button
                    size="sm"
                    variant="ghost"
                    onPress={expanded ? closeReport : () => void openReport(report)}
                    testID={`report-open-${report.id}`}
                  >
                    {expanded ? t("Close") : t("Open")}
                  </Button>
                </View>
                {expanded ? (
                  <Text selectable style={styles.body} testID={`report-body-${report.id}`}>
                    {report.body}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  badge: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface2,
  },
  badgeText: { color: theme.colors.foreground, fontSize: theme.fontSize.xs },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  newFeed: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  newFeedInput: { flex: 1, minWidth: 0, maxWidth: 320 },
  empty: { gap: theme.spacing[1], paddingVertical: theme.spacing[2] },
  emptyTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  list: { gap: 0 },
  report: {
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  reportHead: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  reportText: { flex: 1, minWidth: 0, gap: 2 },
  reportTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  reportTitleRead: { fontWeight: theme.fontWeight.normal },
  body: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    paddingLeft: theme.spacing[4],
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: theme.borderRadius.full,
    backgroundColor: "transparent",
  },
  dotUnread: { backgroundColor: theme.colors.statusWarning },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
