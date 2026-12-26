import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ScrollableCodeSurface, SurfaceCard } from "@/components/ui/scrollable-code-surface";
import { DiffViewer } from "@/components/diff-viewer";
import { buildLineDiff, type DiffLine } from "@/utils/tool-call-parsers";
import { useHighlightedDiffLines } from "@/utils/diff-highlight";

const NO_DIFF_LINES: DiffLine[] = [];

/**
 * buildLineDiff allocates a full line LCS table, then a word LCS table for every adjacent
 * remove/add pair, and DiffViewer renders one row per diff line. These display-only bounds keep
 * all three small; anything larger is shown as the exact versions instead.
 */
export const MAX_LINE_DIFF_CELLS = 1_000_000;
export const MAX_DIFF_ROWS = 3_000;
export const MAX_WORD_DIFF_CELLS = 2_000_000;

type ReviewView = "changes" | "captured" | "latest";

/** Matches splitIntoWords in tool-call-parsers: alternating runs of word and non-word characters. */
function lineWordCounts(text: string): number[] {
  if (!text) return [];
  // CRLF normalization keeps the line count; a retained "\r" can only overcount by one run.
  return text.split("\n").map((line) => line.match(/\w+|\W+/gu)?.length ?? 0);
}

/**
 * Each remove/add pair joins a distinct line from each side, so the summed word tables are at
 * most (all words + lines) on one side times (longest line + 1) on the other.
 */
export function lineDiffWithinBounds(captured: string, latest: string): boolean {
  if (captured.length + latest.length === 0) return true;
  const before = lineWordCounts(captured);
  const after = lineWordCounts(latest);
  if (before.length + after.length > MAX_DIFF_ROWS) return false;
  if ((before.length + 1) * (after.length + 1) > MAX_LINE_DIFF_CELLS) return false;
  const sum = (counts: number[]) => counts.reduce((total, count) => total + count + 1, 0);
  const widest = (counts: number[]) => counts.reduce((max, count) => Math.max(max, count + 1), 1);
  const wordCells = Math.min(sum(before) * widest(after), sum(after) * widest(before));
  return wordCells <= MAX_WORD_DIFF_CELLS;
}

export function summarizeLineChanges(captured: string, latest: string) {
  if (!lineDiffWithinBounds(captured, latest)) return null;
  const diff = buildLineDiff(captured, latest);
  let added = 0;
  let removed = 0;
  for (const line of diff) {
    if (line.type === "add") added++;
    if (line.type === "remove") removed++;
  }
  return { diff, added, removed };
}

interface Props {
  path: string;
  captured: string;
  latest: string;
  compact: boolean;
  disabled: boolean;
  checking: boolean;
  onCheck: () => void;
  onRefresh: () => void;
}

/**
 * Read-only comparison of the attached capture and the latest checked read. The line diff keeps
 * every line in context; the exact versions stay one tap away for byte-level differences.
 */
export function FreshnessReview({
  path,
  captured,
  latest,
  compact,
  disabled,
  checking,
  onCheck,
  onRefresh,
}: Props) {
  const { t } = useTranslation();
  const plainSummary = useMemo(() => summarizeLineChanges(captured, latest), [captured, latest]);
  const highlightedDiff = useHighlightedDiffLines(plainSummary?.diff ?? NO_DIFF_LINES, path);
  const summary = useMemo(
    () => (plainSummary ? { ...plainSummary, diff: highlightedDiff } : null),
    [plainSummary, highlightedDiff],
  );
  const [view, setView] = useState<ReviewView>(summary ? "changes" : "captured");
  // A recheck can make the comparison too large; fall back to the exact versions.
  const shown: ReviewView = view === "changes" && !summary ? "captured" : view;
  const maxHeight = compact ? 200 : 280;
  const options = useMemo(
    () => [
      {
        value: "changes" as const,
        label: t("workspaceChrome.composer.fileFreshness.view.changes", {
          defaultValue: "Changes",
        }),
        disabled: !summary,
        testID: "file-freshness-view-changes",
      },
      {
        value: "captured" as const,
        label: t("workspaceChrome.composer.fileFreshness.view.captured", {
          defaultValue: "Captured",
        }),
        testID: "file-freshness-view-captured",
      },
      {
        value: "latest" as const,
        label: t("workspaceChrome.composer.fileFreshness.view.latest", { defaultValue: "Latest" }),
        testID: "file-freshness-view-latest",
      },
    ],
    [summary, t],
  );

  let note: string | null = null;
  if (!summary)
    note = t("workspaceChrome.composer.fileFreshness.comparison.tooLarge", {
      defaultValue: "Too large to compare line by line. Each version is shown in full.",
    });
  else if (summary.added === 0 && summary.removed === 0)
    note = t("workspaceChrome.composer.fileFreshness.comparison.lineEndings", {
      defaultValue: "Only line endings changed. Compare the exact versions.",
    });

  return (
    <View style={styles.review} testID="file-freshness-comparison">
      <View style={styles.toolbar}>
        <SegmentedControl size="sm" options={options} value={shown} onValueChange={setView} />
        {summary && (summary.added > 0 || summary.removed > 0) ? (
          <Text
            style={styles.stats}
            accessibilityLabel={t("workspaceChrome.composer.fileFreshness.comparison.statsLabel", {
              defaultValue: "{{added}} lines added, {{removed}} lines removed",
              added: summary.added,
              removed: summary.removed,
            })}
          >
            <Text style={styles.added}>+{summary.added}</Text>{" "}
            <Text style={styles.removed}>−{summary.removed}</Text>
          </Text>
        ) : null}
      </View>
      {note ? <Text style={styles.note}>{note}</Text> : null}
      {shown === "changes" && summary ? (
        <SurfaceCard tone="surface1" codeSurface testID="file-freshness-diff">
          <ScrollView style={{ maxHeight }} nestedScrollEnabled>
            <DiffViewer diffLines={summary.diff} />
          </ScrollView>
        </SurfaceCard>
      ) : (
        <ScrollableCodeSurface
          maxHeight={maxHeight}
          testID={`file-freshness-version-${shown}`}
          accessibilityLabel={
            shown === "latest"
              ? t("workspaceChrome.composer.fileFreshness.latest", {
                  defaultValue: "Latest checked file",
                })
              : t("workspaceChrome.composer.fileFreshness.captured", {
                  defaultValue: "Captured attachment",
                })
          }
        >
          {/* One text node: a string child would mount one row per line. */}
          <Text selectable>{shown === "latest" ? latest : captured}</Text>
        </ScrollableCodeSurface>
      )}
      <View style={styles.footer}>
        <Text style={styles.note}>
          {t("workspaceChrome.composer.fileFreshness.comparison.refreshHint", {
            defaultValue:
              "Rereads the file and replaces the captured text. Your message and the file stay as they are.",
          })}
        </Text>
        <View style={styles.footerActions}>
          <Button
            size="sm"
            variant="ghost"
            onPress={onCheck}
            disabled={disabled}
            loading={checking}
            hitSlop={compact ? 6 : undefined}
            accessibilityLabel={t(
              "workspaceChrome.composer.fileFreshness.comparison.checkAgainLabel",
              {
                defaultValue: "Check the file again without changing the attachment",
              },
            )}
            testID="file-freshness-review-check"
          >
            {t("workspaceChrome.composer.fileFreshness.checkAgain", {
              defaultValue: "Check again",
            })}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onPress={onRefresh}
            disabled={disabled}
            hitSlop={compact ? 6 : undefined}
            testID="file-freshness-refresh"
          >
            {t("workspaceChrome.composer.fileFreshness.refresh", {
              defaultValue: "Attach latest version",
            })}
          </Button>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  review: { gap: theme.spacing[2], paddingTop: theme.spacing[1] },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  stats: { fontSize: theme.fontSize.sm, fontFamily: theme.fontFamily.mono },
  added: { color: theme.colors.statusSuccess },
  removed: { color: theme.colors.statusDanger },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  footerActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
    maxWidth: "100%",
  },
}));
