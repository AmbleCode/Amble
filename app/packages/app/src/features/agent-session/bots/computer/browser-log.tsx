import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { BotComputerBrowserLog } from "@getpaseo/protocol/bot-computer";
import { Button } from "@/components/ui/button";
import { ScrollView } from "@/components/ui/scroll-view";
import { styles } from "../styles";

// The row layout (level and status marks, newest last, older rows folded) is adapted from
// CopilotKit/OpenBot's browser log card, MIT; see legal/third-party-notices.txt.
const ROWS = 8;

export type BrowserLogEntries = Pick<BotComputerBrowserLog, "console" | "network">;

function pathOf(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}${parsed.search}` || url;
  } catch {
    return url;
  }
}

function levelStyle(level: string) {
  if (level === "error") return styles.error;
  return level === "warning" || level === "warn" ? logStyles.warning : styles.text;
}

function Folded<T>({ rows, render }: { rows: T[]; render(row: T, index: number): ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((was) => !was), []);
  const folds = rows.length > ROWS + 2;
  return (
    <>
      {(folds && !open ? rows.slice(-ROWS) : rows).map(render)}
      {folds ? (
        <Button variant="ghost" size="sm" onPress={toggle}>
          {open
            ? t("botsBrowserLog.fewer")
            : t("botsBrowserLog.more", { count: rows.length - ROWS })}
        </Button>
      ) : null}
    </>
  );
}

function consoleRow(entry: BrowserLogEntries["console"][number], index: number) {
  return (
    <Text key={`${entry.timestamp}-${index}`} style={levelStyle(entry.level)} numberOfLines={4}>
      {`${entry.level}: ${entry.message}`}
    </Text>
  );
}

function networkRow(entry: BrowserLogEntries["network"][number], index: number) {
  const failed = (entry.status ?? 0) >= 400;
  return (
    <Text
      key={`${entry.startTime}-${index}`}
      style={failed ? styles.error : styles.text}
      numberOfLines={2}
    >
      {[entry.method, entry.status, pathOf(entry.url)].filter(Boolean).join(" ")}
    </Text>
  );
}

export function BrowserLogView({ log }: { log: BrowserLogEntries }) {
  const { t } = useTranslation();
  return (
    <ScrollView style={logStyles.scroll} nestedScrollEnabled testID="bot-browser-log">
      <View style={styles.section}>
        <Text style={styles.muted}>{t("botsBrowserLog.console")}</Text>
        {log.console.length ? (
          <Folded rows={log.console} render={consoleRow} />
        ) : (
          <Text style={styles.muted}>{t("botsBrowserLog.noMessages")}</Text>
        )}
        <Text style={styles.muted}>{t("botsBrowserLog.network")}</Text>
        {log.network.length ? (
          <Folded rows={log.network} render={networkRow} />
        ) : (
          <Text style={styles.muted}>{t("botsBrowserLog.noRequests")}</Text>
        )}
      </View>
    </ScrollView>
  );
}

/** The owner's read of the granted tab. Loads when opened and on Refresh; it never polls. */
export function BrowserLogSection({ load }: { load(): Promise<BotComputerBrowserLog> }) {
  const { t } = useTranslation();
  const [log, setLog] = useState<BotComputerBrowserLog | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    setBusy(true);
    setFailure(null);
    try {
      const next = await load();
      if (latest.current === turn) setLog(next);
    } catch (error) {
      if (latest.current !== turn) return;
      setLog(null);
      setFailure(error instanceof Error ? error.message : "BOT_COMPUTER_UNAVAILABLE");
    } finally {
      if (latest.current === turn) setBusy(false);
    }
  }, [load]);
  useEffect(() => {
    void refresh();
    return () => {
      latest.current += 1;
    };
  }, [refresh]);
  const press = useCallback(() => {
    void refresh();
  }, [refresh]);
  return (
    <View style={styles.section}>
      <Text style={styles.muted}>{t("botsBrowserLog.hint")}</Text>
      {failure ? (
        <Text style={styles.error} accessibilityRole="alert">
          {t("botsBrowserLog.failed", { code: failure })}
        </Text>
      ) : null}
      {log ? <BrowserLogView log={log} /> : null}
      <Button variant="outline" size="sm" disabled={busy} onPress={press}>
        {busy ? t("botsBrowserLog.loading") : t("botsBrowserLog.refresh")}
      </Button>
    </View>
  );
}

const logStyles = StyleSheet.create((theme) => ({
  scroll: { maxHeight: 280, flexGrow: 0, minHeight: 0 },
  warning: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
}));
