import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { ChevronDown, ChevronRight } from "lucide-react-native";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { settingsStyles } from "@/styles/settings";
import {
  filterHelpSections,
  helpCenterSections,
  type HelpArticle,
  type HelpTopicId,
} from "./help-center-model";
import { getFirstLoadWalkthroughOffer } from "./first-load-owner";

const SNAP_POINTS = ["85%", "95%"];

/** Mounted only on request. Closing restores the existing workspace without navigation. */
export function HelpCenterSheet({
  onClose,
  onOpenGuide,
  onDiagnostics,
  onReportIssue,
  onAskAmble,
}: {
  onClose: () => void;
  onOpenGuide: () => void;
  onDiagnostics: () => void;
  onReportIssue?: () => void;
  /** Makes or opens Amble Helper; called only on an explicit press. */
  onAskAmble?: () => Promise<void> | void;
}) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState<HelpTopicId | "all">("all");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set(["overview"]));
  const [asking, setAsking] = useState(false);
  const [askFailed, setAskFailed] = useState(false);
  const allSections = useMemo(() => helpCenterSections(t), [t]);
  const matches = filterHelpSections(allSections, query);
  const sections = topic === "all" ? matches : matches.filter((section) => section.id === topic);
  const visibleArticles = sections.flatMap((section) => section.articles);
  const allExpanded =
    visibleArticles.length > 0 && visibleArticles.every(({ id }) => expanded.has(id));
  const topicOptions = useMemo(
    () => [
      {
        id: "all",
        value: "all" as const,
        label: t("helpCenter.allTopics"),
        testID: "help-topic-all",
      },
      ...allSections.map((section) => ({
        id: section.id,
        value: section.id,
        label: section.title,
        testID: `help-topic-${section.id}`,
      })),
    ],
    [allSections, t],
  );
  const selectedTopic = topicOptions.find((option) => option.value === topic)!;
  const selectTopic = useCallback((value: HelpTopicId | "all") => setTopic(value), []);
  const changeQuery = useCallback(
    (value: string) => {
      setQuery(value);
      setTopic("all");
      // Answers containing a search match are readable immediately, including step text.
      setExpanded(
        new Set(
          value.trim()
            ? filterHelpSections(allSections, value).flatMap((section) =>
                section.articles.map((article) => article.id),
              )
            : ["overview"],
        ),
      );
    },
    [allSections],
  );
  const toggleArticle = useCallback((articleId: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(articleId)) next.delete(articleId);
      else next.add(articleId);
      return next;
    });
  }, []);
  const toggleAll = useCallback(() => {
    setExpanded((current) => {
      const next = new Set(current);
      for (const { id } of visibleArticles) {
        if (allExpanded) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }, [allExpanded, visibleArticles]);
  const openGuide = useCallback(() => {
    getFirstLoadWalkthroughOffer().dismiss();
    onOpenGuide();
  }, [onOpenGuide]);
  const askAmble = useCallback(async () => {
    if (!onAskAmble || asking) return;
    setAsking(true);
    setAskFailed(false);
    try {
      await onAskAmble();
    } catch {
      setAskFailed(true);
    } finally {
      setAsking(false);
    }
  }, [asking, onAskAmble]);
  const header = useMemo<SheetHeader>(
    () => ({
      title: t("productHelp.title"),
      search: {
        onChange: changeQuery,
        placeholder: t("productHelp.searchHelp"),
        testID: "help-center-search",
      },
    }),
    [changeQuery, t],
  );
  const footer = useMemo(
    () => (
      <View style={styles.actions}>
        {onAskAmble ? (
          <Button
            variant="default"
            onPress={() => void askAmble()}
            disabled={asking}
            style={styles.utility}
            textStyle={styles.utilityText}
            testID="help-center-ask-amble"
          >
            {t("ambleHelper.askAmble")}
          </Button>
        ) : null}
        <Button
          variant="outline"
          onPress={openGuide}
          style={styles.utility}
          textStyle={styles.utilityText}
          testID="help-center-walkthrough"
        >
          {t("productHelp.walkthrough")}
        </Button>
        <Button
          variant="ghost"
          onPress={onDiagnostics}
          style={styles.utility}
          textStyle={styles.utilityText}
          testID="help-center-diagnostics"
        >
          {t("sidebar.help.diagnostics")}
        </Button>
        {onReportIssue ? (
          <Button
            variant="ghost"
            onPress={onReportIssue}
            style={styles.utility}
            textStyle={styles.utilityText}
            testID="help-center-report-issue"
          >
            {t("sidebar.help.github")}
          </Button>
        ) : null}
      </View>
    ),
    [t, openGuide, onDiagnostics, onReportIssue, onAskAmble, askAmble, asking],
  );

  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      snapPoints={SNAP_POINTS}
      desktopMaxWidth={720}
      desktopHeight="85%"
      testID="product-help-sheet"
      footer={footer}
    >
      <View style={styles.content}>
        {askFailed ? (
          <Text style={styles.askError} accessibilityRole="alert" testID="help-center-ask-error">
            {t("ambleHelper.failed")}
          </Text>
        ) : null}
        <SelectField<HelpTopicId | "all">
          label={t("helpCenter.browseTopics")}
          value={topic}
          selectedDisplay={selectedTopic}
          options={topicOptions}
          onChange={selectTopic}
          placeholder={t("helpCenter.allTopics")}
          emptyText={t("common.empty.noResults")}
          testID="help-topic-select"
          triggerTestID="help-topic-select-trigger"
        />
        <View style={styles.resultsToolbar}>
          <Text
            style={settingsStyles.rowHint}
            accessibilityLiveRegion="polite"
            testID="help-result-count"
          >
            {t(query.trim() ? "helpCenter.results" : "helpCenter.articleCount", {
              count: visibleArticles.length,
            })}
          </Text>
          {visibleArticles.length > 0 ? (
            <Button variant="ghost" onPress={toggleAll} testID="help-center-expand-all">
              {t(allExpanded ? "helpCenter.collapseAll" : "helpCenter.expandAll")}
            </Button>
          ) : null}
        </View>
        {!(i18n.resolvedLanguage ?? i18n.language).startsWith("en") ? (
          <Text style={settingsStyles.rowHint} testID="help-center-language-note">
            {t("helpCenter.englishDetails")}
          </Text>
        ) : null}
        {sections.map((section) => (
          <SettingsSection key={section.id} title={section.title}>
            <SettingsCard>
              {section.articles.map((article) => (
                <HelpArticleRow
                  key={article.id}
                  article={article}
                  expanded={expanded.has(article.id)}
                  onToggle={toggleArticle}
                />
              ))}
            </SettingsCard>
          </SettingsSection>
        ))}
        {sections.length === 0 ? (
          <View style={styles.empty} accessibilityLiveRegion="polite">
            <Text style={settingsStyles.rowTitle}>{t("common.empty.noResults")}</Text>
            <Text style={settingsStyles.rowHint}>{t("helpCenter.noResultsHint")}</Text>
          </View>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

function HelpArticleRow({
  article,
  expanded,
  onToggle,
}: {
  article: HelpArticle;
  expanded: boolean;
  onToggle: (articleId: string) => void;
}) {
  const { t } = useTranslation();
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  const handleToggle = useCallback(() => onToggle(article.id), [article.id, onToggle]);
  return (
    <View testID={`help-article-${article.id}`}>
      <Button
        variant="ghost"
        onPress={handleToggle}
        accessibilityState={accessibilityState}
        leftIcon={expanded ? ChevronDown : ChevronRight}
        style={styles.question}
        textStyle={styles.questionText}
        testID={`help-question-${article.id}`}
      >
        {article.title}
      </Button>
      {expanded ? (
        <View style={styles.answer} testID={`help-answer-${article.id}`}>
          <Text selectable style={styles.prose}>
            {article.text}
          </Text>
          {article.steps.map((step, index) => (
            <View key={step} style={styles.step}>
              <Text style={styles.stepNumber}>{index + 1}.</Text>
              <Text selectable style={styles.stepText}>
                {step}
              </Text>
            </View>
          ))}
          <View style={styles.recovery}>
            <Text style={settingsStyles.rowTitle}>{t("helpCenter.recovery")}</Text>
            <Text selectable style={styles.prose}>
              {article.recovery}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: { gap: theme.spacing[4], paddingVertical: theme.spacing[4] },
  question: { justifyContent: "flex-start", height: "auto", minHeight: 44 },
  questionText: { flex: 1, textAlign: "left" },
  answer: {
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[4],
    gap: theme.spacing[3],
  },
  prose: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.content },
  step: { flexDirection: "row", gap: theme.spacing[2], alignItems: "flex-start" },
  stepNumber: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.content },
  stepText: { color: theme.colors.foreground, fontSize: theme.fontSize.content, flex: 1 },
  recovery: { gap: theme.spacing[2] },
  resultsToolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  empty: { gap: theme.spacing[2] },
  askError: { color: theme.colors.statusDanger, fontSize: theme.fontSize.base },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  utility: { maxWidth: "100%" },
  utilityText: { flexShrink: 1, textAlign: "center" },
}));
