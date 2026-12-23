import type { ReactElement, RefObject } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Text,
  View,
  type GestureResponderEvent,
  type PressableStateCallbackType,
} from "react-native";
import Star from "lucide-react-native/icons/star";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import type { Theme } from "@/styles/theme";
import type { RecentPrompt } from "./model";
import { rankPromptMatches } from "./ranking";
import type { PromptSearchScope } from "./starred-store";

const ThemedStar = withUnistyles(Star);

export interface RecentPromptsPickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchorRef: RefObject<View | null>;
  items: readonly RecentPrompt[];
  onSelectPrompt: (promptId: string) => void;
  scope?: PromptSearchScope;
  availableScopes?: readonly PromptSearchScope[];
  onScopeChange?: (scope: PromptSearchScope) => void;
  onToggleStar?: (prompt: RecentPrompt) => void;
  onStarDraft?: () => boolean;
  canStarDraft?: boolean;
  isLoading?: boolean;
}

type RowPressState = PressableStateCallbackType & { hovered?: boolean };

function RecentPromptRow({
  prompt,
  active,
  testID,
  onPress,
  onToggleStar,
  starLabel,
  unstarLabel,
}: {
  prompt: RecentPrompt;
  active: boolean;
  testID: string;
  onPress: () => void;
  onToggleStar?: (prompt: RecentPrompt) => void;
  starLabel: string;
  unstarLabel: string;
}): ReactElement {
  const isStarred = prompt.starredId != null || prompt.section === "starred";
  const rowStyle = useCallback(
    ({ pressed, hovered = false }: RowPressState) => [
      styles.row,
      hovered && styles.rowHighlighted,
      pressed && styles.rowHighlighted,
      active && styles.rowHighlighted,
    ],
    [active],
  );
  const handleStarPress = useCallback(
    (event?: GestureResponderEvent) => {
      event?.stopPropagation?.();
      onToggleStar?.(prompt);
    },
    [onToggleStar, prompt],
  );
  const starIconProps = useCallback(
    (theme: Theme) => ({
      color: isStarred ? theme.colors.statusWarning : theme.colors.foregroundMuted,
      fill: isStarred ? theme.colors.statusWarning : "none",
    }),
    [isStarred],
  );

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={prompt.excerpt}
      onPress={onPress}
      style={rowStyle}
    >
      <View style={styles.rowTextWrap}>
        {prompt.title ? (
          <Text numberOfLines={1} ellipsizeMode="tail" style={styles.promptTitle}>
            {prompt.title}
          </Text>
        ) : null}
        <Text numberOfLines={2} ellipsizeMode="tail" style={styles.excerpt}>
          {prompt.excerpt}
        </Text>
      </View>
      {onToggleStar ? (
        <Pressable
          testID={`recent-prompt-star-${prompt.id}`}
          accessibilityRole="button"
          accessibilityLabel={isStarred ? unstarLabel : starLabel}
          onPress={handleStarPress}
          style={styles.starButton}
        >
          <ThemedStar size={14} uniProps={starIconProps} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

const SCOPE_KEY_BY_VALUE: Record<PromptSearchScope, string> = {
  thread: "composer.recentPrompts.scopeThread",
  project: "composer.recentPrompts.scopeProject",
  all: "composer.recentPrompts.scopeAll",
};

export function RecentPromptsPicker({
  open,
  onOpenChange,
  anchorRef,
  items,
  onSelectPrompt,
  scope,
  availableScopes,
  onScopeChange,
  onToggleStar,
  onStarDraft,
  canStarDraft,
  isLoading,
}: RecentPromptsPickerProps): ReactElement {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");

  // A parent-controlled close never runs the Combobox's own handleClose, so mirror
  // the query reset here to keep the next open from showing a stale filter.
  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const hasQuery = query.trim().length > 0;

  const filteredItems = useMemo(() => {
    if (!hasQuery) return items;
    const normalizedQuery = query.trim().toLowerCase();
    const now = Date.now();
    const starred = items.filter((item) => item.starredId != null || item.section === "starred");
    const recent = items.filter((item) => item.starredId == null && item.section !== "starred");
    const rankedStarred = rankPromptMatches(
      query,
      starred.map((item) => ({
        item,
        text: item.title ? `${item.title}\n${item.text}` : item.text,
        time: item.createdAt ?? 0,
        exactTitleMatch: item.title?.toLowerCase() === normalizedQuery,
      })),
      now,
    );
    const rankedRecent = rankPromptMatches(
      query,
      recent.map((item) => ({
        item,
        text: item.text,
        time: item.createdAt ?? 0,
      })),
      now,
    );
    return [...rankedStarred, ...rankedRecent];
  }, [hasQuery, items, query]);

  const byId = useMemo(
    () => new Map(filteredItems.map((item) => [item.id, item] as const)),
    [filteredItems],
  );
  const options = useMemo<ComboboxOption[]>(
    () =>
      filteredItems.map((item) => ({
        id: item.id,
        label: item.text,
      })),
    [filteredItems],
  );

  const starLabel = t("composer.recentPrompts.star");
  const unstarLabel = t("composer.recentPrompts.unstar");

  const renderOption = useCallback(
    ({
      option,
      active,
      onPress,
    }: {
      option: ComboboxOption;
      active: boolean;
      onPress: () => void;
    }): ReactElement => {
      const prompt = byId.get(option.id);
      if (!prompt) return <View key={option.id} />;
      return (
        <RecentPromptRow
          prompt={prompt}
          active={active}
          testID={`recent-prompt-option-${option.id}`}
          onPress={onPress}
          onToggleStar={onToggleStar}
          starLabel={starLabel}
          unstarLabel={unstarLabel}
        />
      );
    },
    [byId, onToggleStar, starLabel, unstarLabel],
  );

  const emptyText = hasQuery
    ? t("composer.recentPrompts.noMatch")
    : t("composer.recentPrompts.empty");

  const toolbar = useMemo(() => {
    if (!availableScopes || availableScopes.length <= 1 || !onScopeChange || !scope) {
      return undefined;
    }
    return (
      <View style={styles.toolbar} testID="prompt-search-scope-toolbar">
        {availableScopes.map((candidate) => {
          const active = candidate === scope;
          return (
            <Pressable
              key={candidate}
              testID={`prompt-search-scope-${candidate}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onScopeChange(candidate)}
              style={[styles.scopeTab, active && styles.scopeTabActive]}
            >
              <Text style={[styles.scopeLabel, active && styles.scopeLabelActive]}>
                {t(SCOPE_KEY_BY_VALUE[candidate])}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  }, [availableScopes, onScopeChange, scope, t]);

  const footer = useMemo(() => {
    const showHint = items.length > 0;
    const showStarDraft = Boolean(canStarDraft && onStarDraft);
    const showLoading = Boolean(isLoading);
    if (!showHint && !showStarDraft && !showLoading) return undefined;
    return (
      <View style={styles.footer}>
        <View style={styles.footerMeta}>
          {showLoading ? (
            <Text style={styles.hint}>{t("composer.recentPrompts.loading")}</Text>
          ) : showHint ? (
            <Text style={styles.hint}>{t("composer.recentPrompts.hint")}</Text>
          ) : null}
        </View>
        {showStarDraft ? (
          <Pressable
            testID="prompt-search-star-draft"
            accessibilityRole="button"
            onPress={() => {
              onStarDraft?.();
            }}
            style={styles.starDraftButton}
          >
            <Text style={styles.starDraftLabel}>{t("composer.recentPrompts.starDraft")}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }, [canStarDraft, isLoading, items.length, onStarDraft, t]);

  return (
    <Combobox
      options={options}
      value=""
      onSelect={onSelectPrompt}
      searchable
      remoteSearch
      title={t("composer.recentPrompts.title")}
      searchPlaceholder={t("composer.recentPrompts.searchPlaceholder")}
      open={open}
      onOpenChange={onOpenChange}
      onSearchQueryChange={setQuery}
      desktopPlacement="top-start"
      anchorRef={anchorRef}
      emptyText={emptyText}
      renderOption={renderOption}
      toolbar={toolbar}
      footer={footer}
    />
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 36,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  rowHighlighted: {
    backgroundColor: theme.colors.surface1,
  },
  rowTextWrap: {
    flex: 1,
    flexShrink: 1,
    gap: 2,
  },
  promptTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foregroundMuted,
  },
  excerpt: {
    flexShrink: 1,
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  starButton: {
    padding: theme.spacing[1],
    borderRadius: theme.borderRadius.sm,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[3],
    paddingBottom: theme.spacing[2],
  },
  scopeTab: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: 3,
    borderRadius: theme.borderRadius.sm,
  },
  scopeTabActive: {
    backgroundColor: theme.colors.surface1,
  },
  scopeLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  scopeLabelActive: {
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.medium,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  footerMeta: {
    flex: 1,
    flexShrink: 1,
  },
  hint: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  starDraftButton: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: 3,
    borderRadius: theme.borderRadius.sm,
  },
  starDraftLabel: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
}));
