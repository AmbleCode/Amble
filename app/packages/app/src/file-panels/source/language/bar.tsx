import { Text, ScrollView, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import type { LanguageStatus } from "./session";
import type { LanguageNavigation } from "./extensions";

export interface LanguageResults {
  items: ReadonlyArray<{ path: string; line: number; character: number; preview?: string }>;
  outside: number;
}

type LanguageResult = LanguageResults["items"][number];

/**
 * Under the editor: the question before a language server first runs, why there is none, and the
 * results of a definition or reference lookup.
 */
export function LanguageBar({
  status,
  host,
  results,
  dismissed,
  onAllow,
  onDismiss,
  onRetry,
  onForget,
  onNavigate,
  onOpen,
  onCloseResults,
}: {
  status: LanguageStatus;
  host: string;
  results: LanguageResults | null;
  dismissed: boolean;
  onAllow(): void;
  onDismiss(): void;
  onRetry(): void;
  onForget(): void;
  onNavigate(kind: LanguageNavigation): void;
  onOpen(item: LanguageResult): void;
  onCloseResults(): void;
}) {
  const running = status.state === "ready" || status.state === "error";
  const offersActions = running || status.basic === true;
  const offersNotice =
    status.state === "error" ||
    (!dismissed && ["ask", "missing", "blocked"].includes(status.state));
  if (!offersNotice && !offersActions && !results) return null;
  return (
    <View style={styles.container} testID="language-bar">
      {results ? <Results results={results} onOpen={onOpen} onClose={onCloseResults} /> : null}
      {offersNotice ? (
        <Notice
          status={status}
          host={host}
          onAllow={onAllow}
          onRetry={onRetry}
          onDismiss={onDismiss}
        />
      ) : null}
      {offersActions ? (
        <Actions
          name={running ? (status.server?.name ?? "") : null}
          onNavigate={onNavigate}
          onForget={onForget}
        />
      ) : null}
    </View>
  );
}

function noticeText(t: TFunction, status: LanguageStatus, host: string): string {
  const { state, server, basic } = status;
  if (state === "ask" && server) {
    const key =
      server.source === "project" ? "languageServices.askProject" : "languageServices.askComputer";
    return t(key, { name: server.name, host, executable: server.executable });
  }
  if (state === "blocked") return t("languageServices.blocked");
  if (state === "error") return t("languageServices.failed");
  const missing = t("languageServices.missing", {
    host,
    names: status.lookedFor?.join(", ") ?? "",
  });
  return basic ? `${missing} ${t("languageServices.basic")}` : missing;
}

function Notice({
  status,
  host,
  onAllow,
  onRetry,
  onDismiss,
}: {
  status: LanguageStatus;
  host: string;
  onAllow(): void;
  onRetry(): void;
  onDismiss(): void;
}) {
  const { t } = useTranslation();
  const { state } = status;
  return (
    <View style={styles.row}>
      <Text style={styles.text}>{noticeText(t, status, host)}</Text>
      {state === "ask" ? (
        <Button size="sm" onPress={onAllow} testID="language-allow">
          {t("languageServices.allow")}
        </Button>
      ) : null}
      {state === "missing" || state === "error" ? (
        <Button variant="outline" size="sm" onPress={onRetry}>
          {t("common.actions.retry")}
        </Button>
      ) : null}
      {state === "error" ? null : (
        <Button variant="ghost" size="sm" onPress={onDismiss}>
          {t("languageServices.notNow")}
        </Button>
      )}
    </View>
  );
}

/** `name` is the running server, or null for the built-in basics. */
function Actions({
  name,
  onNavigate,
  onForget,
}: {
  name: string | null;
  onNavigate(kind: LanguageNavigation): void;
  onForget(): void;
}) {
  const { t } = useTranslation();
  const definition = () => onNavigate("definition");
  const references = () => onNavigate("references");
  return (
    <View style={styles.row}>
      <Text style={styles.name} numberOfLines={1}>
        {name ?? t("languageServices.basicName")}
      </Text>
      <Button variant="ghost" size="sm" onPress={definition}>
        {t("languageServices.definition")}
      </Button>
      {name === null ? null : (
        <>
          <Button variant="ghost" size="sm" onPress={references}>
            {t("languageServices.references")}
          </Button>
          <Button variant="ghost" size="sm" onPress={onForget} testID="language-turn-off">
            {t("languageServices.turnOff")}
          </Button>
        </>
      )}
    </View>
  );
}

function Results({
  results,
  onOpen,
  onClose,
}: {
  results: LanguageResults;
  onOpen(item: LanguageResult): void;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const found =
    results.items.length === 0
      ? t("languageServices.nothing")
      : t("languageServices.found", { total: results.items.length });
  const outside =
    results.outside > 0 ? ` · ${t("languageServices.outside", { total: results.outside })}` : "";
  return (
    <View testID="language-results">
      <View style={styles.row}>
        <Text style={styles.text}>{found + outside}</Text>
        <Button variant="ghost" size="sm" onPress={onClose}>
          {t("common.actions.close")}
        </Button>
      </View>
      <ScrollView style={styles.results}>
        {results.items.map((item) => (
          <ResultRow
            key={`${item.path}:${item.line}:${item.character}`}
            item={item}
            onOpen={onOpen}
          />
        ))}
      </ScrollView>
    </View>
  );
}

function ResultRow({ item, onOpen }: { item: LanguageResult; onOpen(item: LanguageResult): void }) {
  const open = () => onOpen(item);
  return (
    <PressHighlight accessibilityRole="button" style={styles.result} onPress={open}>
      <Text style={styles.path} numberOfLines={1}>
        {`${item.path}:${item.line + 1}`}
      </Text>
      <Text style={styles.preview} numberOfLines={1}>
        {item.preview ?? ""}
      </Text>
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    gap: theme.spacing[1],
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  text: {
    flex: 1,
    flexBasis: 220,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  name: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  results: { maxHeight: 160 },
  result: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[1],
  },
  path: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  preview: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.mono,
  },
}));
