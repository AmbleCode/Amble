import { useCallback, useMemo, useRef, useState } from "react";
import {
  ScrollView,
  Text,
  View,
  type LayoutChangeEvent,
  type PressableStateCallbackType,
} from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { openExternalUrl } from "@/utils/open-external-url";
import { GIT_HELP_TOPICS, gitHelpManualUrl, searchGitHelp, type GitHelpTopic } from "./content";

function HelpArticle({ topic, compact }: { topic: GitHelpTopic; compact: boolean }) {
  const { t } = useTranslation();
  const openManual = useCallback(() => {
    void openExternalUrl(gitHelpManualUrl(topic));
  }, [topic]);
  return (
    <View style={styles.article} testID="repository-help-article">
      <Text accessibilityRole="header" style={styles.title}>
        {topic.title}
      </Text>
      <Text style={styles.muted}>{topic.summary}</Text>
      <Text accessibilityRole="header" style={styles.heading}>
        {t("workspaceChrome.panels.repository.help.inAmble")}
      </Text>
      <Text style={styles.body} selectable>
        {topic.inAmble}
      </Text>
      <Text accessibilityRole="header" style={styles.heading}>
        {t("workspaceChrome.panels.repository.help.howTo")}
      </Text>
      {topic.steps.map((step, index) => (
        <View key={step} style={styles.step}>
          <Text style={styles.muted}>{index + 1}.</Text>
          <Text style={[styles.body, styles.stepText]} selectable>
            {step}
          </Text>
        </View>
      ))}
      <Text accessibilityRole="header" style={styles.heading}>
        {t("workspaceChrome.panels.repository.help.examples")}
      </Text>
      <Text style={styles.muted}>{t("workspaceChrome.panels.repository.help.exampleHint")}</Text>
      <Text selectable style={styles.code} testID="repository-help-commands">
        {topic.commands.join("\n")}
      </Text>
      <View style={styles.caution}>
        <Text accessibilityRole="header" style={styles.heading}>
          {t("workspaceChrome.panels.repository.help.caution")}
        </Text>
        <Text style={styles.body} selectable>
          {topic.caution}
        </Text>
      </View>
      <Button
        variant="outline"
        size={compact ? "md" : "sm"}
        onPress={openManual}
        style={styles.start}
      >
        {t("workspaceChrome.panels.repository.help.manual")}
      </Button>
    </View>
  );
}

function HelpTopicRow({
  item,
  selected,
  onSelect,
}: {
  item: GitHelpTopic;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  const onPress = useCallback(() => onSelect(item.id), [onSelect, item.id]);
  const onFocus = useCallback(() => setFocused(true), []);
  const onBlur = useCallback(() => setFocused(false), []);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const rowStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      styles.topic,
      (pressed || selected) && styles.selected,
      focused && styles.focused,
    ],
    [selected, focused],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.title}
      accessibilityState={accessibilityState}
      testID={`repository-help-topic-${item.id}`}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      style={rowStyle}
    >
      <Text style={styles.heading}>
        {item.title}
        {selected ? " ›" : ""}
      </Text>
      <Text style={styles.muted}>{item.summary}</Text>
    </Pressable>
  );
}

function RelatedTopic({
  topic,
  compact,
  onSelect,
}: {
  topic: GitHelpTopic;
  compact: boolean;
  onSelect: (id: string) => void;
}) {
  const onPress = useCallback(() => onSelect(topic.id), [onSelect, topic.id]);
  return (
    <Button variant="outline" size={compact ? "md" : "sm"} onPress={onPress}>
      {topic.title}
    </Button>
  );
}

/** Local help only. No host hooks, subscriptions, timers, command runner or credentials. */
export function RepositoryHelp({
  onClose,
  projectName,
}: {
  onClose: () => void;
  projectName: string;
}) {
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const articleScroll = useRef<ScrollView>(null);
  const searchInput = useRef<EditingTextInputHandle>(null);
  const wide = width >= 640;
  const buttonSize = wide ? "sm" : "md";
  const topics = useMemo(() => searchGitHelp(query), [query]);
  const topic =
    GIT_HELP_TOPICS.find((item) => item.id === selectedId) ?? (wide ? topics[0] : undefined);
  const showList = wide || !topic;
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  const search = useCallback((value: string) => {
    setQuery(value);
    setSelectedId(null);
    articleScroll.current?.scrollTo({ y: 0, animated: false });
  }, []);
  const select = useCallback((id: string) => {
    searchInput.current?.blur();
    setSelectedId(id);
    articleScroll.current?.scrollTo({ y: 0, animated: false });
  }, []);
  const allTopics = useCallback(() => setSelectedId(null), []);
  const close = useCallback(() => {
    searchInput.current?.blur();
    onClose();
  }, [onClose]);
  return (
    <View style={styles.root} onLayout={onLayout} testID="repository-help">
      <View style={styles.header}>
        <Button variant="ghost" size={buttonSize} onPress={close} testID="repository-help-close">
          {t("workspaceChrome.panels.repository.help.back")}
        </Button>
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={styles.heading}>
            {t("workspaceChrome.panels.repository.help.title")}
          </Text>
          <Text style={styles.muted} numberOfLines={2}>
            {projectName}
          </Text>
        </View>
      </View>
      <View style={styles.search}>
        <SearchField
          value={query}
          onChangeText={search}
          inputRef={searchInput}
          placeholder={t("workspaceChrome.panels.repository.help.search")}
          clearAccessibilityLabel={t("workspaceChrome.panels.repository.clearSearch")}
          testID="repository-help-search"
          style={styles.fullWidth}
        />
        <Text style={styles.muted}>{t("workspaceChrome.panels.repository.help.language")}</Text>
      </View>
      <View style={[styles.columns, !wide && styles.stacked]}>
        {showList ? (
          <ScrollView
            style={wide ? styles.rail : styles.full}
            keyboardShouldPersistTaps="handled"
            testID="repository-help-topics"
          >
            {topics.length === 0 ? (
              <Text style={[styles.muted, styles.empty]}>
                {t("workspaceChrome.panels.repository.help.noResults")}
              </Text>
            ) : null}
            {topics.map((item) => (
              <HelpTopicRow
                key={item.id}
                item={item}
                selected={topic?.id === item.id}
                onSelect={select}
              />
            ))}
          </ScrollView>
        ) : null}
        {topic ? (
          <ScrollView
            ref={articleScroll}
            style={wide ? styles.detail : styles.full}
            keyboardShouldPersistTaps="handled"
            testID="repository-help-detail"
          >
            {!wide ? (
              <Button
                variant="ghost"
                size={buttonSize}
                onPress={allTopics}
                style={styles.allTopics}
                testID="repository-help-all-topics"
              >
                {t("workspaceChrome.panels.repository.help.allTopics")}
              </Button>
            ) : null}
            <HelpArticle topic={topic} compact={!wide} />
            <View style={styles.related}>
              <Text accessibilityRole="header" style={styles.heading}>
                {t("workspaceChrome.panels.repository.help.related")}
              </Text>
              <View style={styles.relatedButtons}>
                {topic.related.map((id) => {
                  const related = GIT_HELP_TOPICS.find((item) => item.id === id);
                  return related ? (
                    <RelatedTopic key={id} topic={related} compact={!wide} onSelect={select} />
                  ) : null;
                })}
              </View>
            </View>
          </ScrollView>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: theme.colors.surface0 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  headerText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  search: {
    flexShrink: 0,
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  // This field is stacked above wrapping help text, rather than in a filter row.
  fullWidth: { flex: 0, maxWidth: "100%" },
  columns: { flex: 1, minHeight: 0, flexDirection: "row" },
  stacked: { flexDirection: "column" },
  full: { flex: 1, minWidth: 0 },
  rail: {
    flex: 1,
    minWidth: 0,
    borderRightWidth: theme.borderWidth[1],
    borderRightColor: theme.colors.border,
  },
  detail: { flex: 2, minWidth: 0 },
  topic: {
    gap: theme.spacing[1],
    padding: theme.spacing[3],
    minHeight: theme.spacing[12],
    borderWidth: theme.borderWidth[1],
    borderColor: "transparent",
  },
  selected: { backgroundColor: theme.colors.surfaceSidebarHover },
  focused: { borderColor: theme.colors.foreground },
  article: { padding: theme.spacing[4], gap: theme.spacing[3] },
  title: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  heading: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  body: { fontSize: theme.fontSize.base, color: theme.colors.foreground },
  muted: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  step: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[2] },
  stepText: { flex: 1, minWidth: 0 },
  code: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surfaceSidebarHover,
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
  },
  caution: {
    gap: theme.spacing[2],
    borderLeftWidth: theme.borderWidth[1],
    borderLeftColor: theme.colors.border,
    paddingLeft: theme.spacing[3],
  },
  start: { alignSelf: "flex-start" },
  allTopics: { alignSelf: "flex-start", margin: theme.spacing[3] },
  empty: { padding: theme.spacing[4] },
  related: { padding: theme.spacing[4], paddingTop: 0, gap: theme.spacing[3] },
  relatedButtons: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
