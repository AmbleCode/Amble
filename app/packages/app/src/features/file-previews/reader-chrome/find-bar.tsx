import { useCallback, useEffect, useRef } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { isNative, isWeb } from "@/constants/platform";
import { iconMuted, ReaderIcon } from "./icons";
import { ReaderLiveRegion } from "./live-region";
import { findStatus } from "./find-status";
import { readerText } from "./strings";

const upIcon = <ReaderIcon.Up size={16} uniProps={iconMuted} />;
const downIcon = <ReaderIcon.Down size={16} uniProps={iconMuted} />;
const closeIcon = <ReaderIcon.Close size={16} uniProps={iconMuted} />;

export interface ReaderFindBarProps {
  query: string;
  onChangeQuery: (query: string) => void;
  /** 0-based selected match, or -1. */
  current: number;
  total: number;
  limited?: boolean;
  truncated?: boolean;
  scanning?: boolean;
  progress?: { scanned: number; total: number } | null;
  failed?: boolean;
  onRetry?: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onClose: () => void;
  testID?: string;
}

interface WebKeyEvent {
  key: string;
  shiftKey: boolean;
  preventDefault(): void;
  stopPropagation(): void;
}

/**
 * Find field, match count, step and close. The count is announced politely; a failed scan
 * shows its own message with Retry and is never worded as "no matches". On the web, Enter
 * and Shift+Enter step and Escape closes while focus is inside this bar only.
 */
export function ReaderFindBar({
  query,
  onChangeQuery,
  current,
  total,
  limited = false,
  truncated = false,
  scanning = false,
  progress = null,
  failed = false,
  onRetry,
  onNext,
  onPrevious,
  onClose,
  testID,
}: ReaderFindBarProps) {
  const { t } = useTranslation();
  const input = useRef<EditingTextInputHandle>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const hasQuery = query.trim().length > 0;
  const size = isNative ? "md" : "sm";

  const found = findStatus({
    failed,
    scanning,
    progress,
    hasQuery,
    current,
    total,
    limited,
  });
  const status = found ? readerText(t, found.key, found.values) : "";

  const onKeyDown = useCallback(
    (event: WebKeyEvent) => {
      if (event.key === "Enter") {
        event.preventDefault();
        if (event.shiftKey) onPrevious();
        else onNext();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    },
    [onNext, onPrevious, onClose],
  );
  useEffect(() => {
    if (!isWeb) return;
    const element = input.current?.getNativeRef();
    if (!(element instanceof HTMLElement)) return;
    // RN Web TextInput stops propagation before the enclosing View sees these keys.
    const handleInputKey = (event: KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== "Escape") return;
      event.stopPropagation();
      onKeyDown(event);
    };
    element.addEventListener("keydown", handleInputKey);
    return () => element.removeEventListener("keydown", handleInputKey);
  }, [onKeyDown]);
  const webKeys = isWeb ? { onKeyDown } : {};

  return (
    <View style={styles.bar} testID={testID ?? "reader-find"} {...webKeys}>
      <SearchField
        inputRef={input}
        value={query}
        onChangeText={onChangeQuery}
        placeholder={readerText(t, "readerChrome.find.placeholder")}
        clearAccessibilityLabel={readerText(t, "readerChrome.find.clear")}
        style={styles.field}
      />
      <View style={styles.status}>
        <Text style={failed ? styles.failed : styles.count} numberOfLines={1}>
          {status}
        </Text>
        {truncated && !failed ? (
          <Text style={styles.count} numberOfLines={1}>
            {readerText(t, "readerChrome.find.truncated")}
          </Text>
        ) : null}
      </View>
      <ReaderLiveRegion message={status} />
      {failed && onRetry ? (
        <Button variant="outline" size={size} onPress={onRetry}>
          {readerText(t, "readerChrome.find.retry")}
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size={size}
        disabled={total === 0}
        onPress={onPrevious}
        accessibilityLabel={readerText(t, "readerChrome.find.previous")}
        leftIcon={upIcon}
      />
      <Button
        variant="ghost"
        size={size}
        disabled={total === 0}
        onPress={onNext}
        accessibilityLabel={readerText(t, "readerChrome.find.next")}
        leftIcon={downIcon}
      />
      <Button
        variant="ghost"
        size={size}
        onPress={onClose}
        accessibilityLabel={readerText(t, "readerChrome.find.close")}
        leftIcon={closeIcon}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  bar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  field: { flexGrow: 1, flexShrink: 1, minWidth: 160, maxWidth: 360 },
  status: { flexShrink: 1, minWidth: 0 },
  count: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  failed: { color: theme.colors.palette.red[300], fontSize: theme.fontSize.sm },
}));
