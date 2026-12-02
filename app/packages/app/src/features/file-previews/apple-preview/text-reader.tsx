import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Text,
  View,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import {
  ReaderHeader,
  ReaderFindBar,
  ReaderFindToggle,
  ReaderTextSizeMenu,
  ReaderCopyButton,
  ReaderMarkedText,
  useReaderFind,
  useReaderPreferences,
  useReaderKeyProps,
  readerTextScale,
  readerLineFactor,
  readerMaxWidth,
} from "@/features/file-previews/reader-chrome";
import { appleTextBlocks, appleFindSource, appleMarks, type AppleTextBlock } from "./text-model";
import { appleText } from "./strings";

const keyOf = (block: AppleTextBlock) => String(block.index);
const BLOCKS_PER_PAGE = 20;

/** Mounted once per byte identity; hiding removes all document DOM but retains navigation. */
export function AppleTextReader({
  paragraphs,
  enabled,
  format,
  findRequest = 0,
  onFindClose,
}: {
  paragraphs: string[];
  enabled: boolean;
  format: string;
  findRequest?: number;
  onFindClose?: () => void;
}) {
  const { t } = useTranslation();
  const [hideDuplicates, setHideDuplicates] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  const blocks = useMemo(
    () => appleTextBlocks(paragraphs, hideDuplicates),
    [paragraphs, hideDuplicates],
  );
  const source = useMemo(() => appleFindSource(blocks), [blocks]);
  const pages = Math.max(1, Math.ceil(blocks.length / BLOCKS_PER_PAGE));
  const currentPage = Math.min(page, pages - 1);
  const shown = useMemo(
    () => blocks.slice(currentPage * BLOCKS_PER_PAGE, (currentPage + 1) * BLOCKS_PER_PAGE),
    [blocks, currentPage],
  );
  const find = useReaderFind({ source, enabled });
  const requested = useRef(0);
  useEffect(() => {
    if (enabled && findRequest > requested.current) {
      requested.current = findRequest;
      find.openFind();
    }
  }, [enabled, findRequest, find]);
  const { matches, current, currentMatch, open } = find;
  const marks = useMemo(() => appleMarks(matches, current), [matches, current]);
  const { preferences } = useReaderPreferences();
  const scale = readerTextScale(preferences);
  const line = readerLineFactor(preferences);
  const maxWidth = readerMaxWidth(preferences);
  const list = useRef<FlatList<AppleTextBlock>>(null);
  const offset = useRef(0);
  const pending = useRef<number | null>(null);
  const closeFind = useCallback(() => {
    find.closeFind();
    onFindClose?.();
  }, [find, onFindClose]);
  const toggleFind = useCallback(
    () => (find.open ? closeFind() : find.openFind()),
    [find, closeFind],
  );
  const toggleDisclosure = useCallback(() => setExpanded((value) => !value), []);
  const disclosure = useMemo(
    () => ({ expanded, onToggle: toggleDisclosure }),
    [expanded, toggleDisclosure],
  );
  const toggleDuplicates = useCallback(() => {
    pending.current = null;
    offset.current = 0;
    setPage(0);
    setHideDuplicates((value) => !value);
  }, []);
  const getText = useCallback(() => blocks.map((block) => block.text).join("\n\n"), [blocks]);
  const changePage = useCallback(
    (next: number) => {
      pending.current = null;
      offset.current = 0;
      setPage(Math.max(0, Math.min(pages - 1, next)));
    },
    [pages],
  );
  const previousPage = useCallback(() => changePage(currentPage - 1), [changePage, currentPage]);
  const nextPage = useCallback(() => changePage(currentPage + 1), [changePage, currentPage]);
  const tools = useMemo(
    () => (
      <>
        <ReaderFindToggle open={open} onToggle={toggleFind} />
        <ReaderTextSizeMenu />
        <ReaderCopyButton getText={getText} label={appleText(t, "apple.copy")} />
      </>
    ),
    [open, toggleFind, getText, t],
  );
  const more = useMemo(
    () => (
      <DropdownMenuItem onSelect={toggleDuplicates}>
        {appleText(t, hideDuplicates ? "apple.duplicates.show" : "apple.duplicates.hide")}
      </DropdownMenuItem>
    ),
    [toggleDuplicates, hideDuplicates, t],
  );
  const keys = useReaderKeyProps(
    useCallback(
      (action) => {
        if (action === "find") {
          find.openFind();
          return true;
        }
        if (action === "close" && find.open) {
          closeFind();
          return true;
        }
        return false;
      },
      [find, closeFind],
    ),
  );
  useLayoutEffect(() => {
    if (enabled) list.current?.scrollToOffset({ offset: offset.current, animated: false });
    else pending.current = null;
  }, [enabled, currentPage]);
  const jump = useCallback((index: number) => {
    pending.current = index;
    list.current?.scrollToIndex({ index, animated: false, viewPosition: 0.15 });
  }, []);
  const previousMatch = useRef<string | null>(null);
  const matchKey = currentMatch ? `${currentMatch.itemId}:${currentMatch.start}` : null;
  useEffect(() => {
    if (!enabled) {
      pending.current = null;
      return;
    }
    if (!currentMatch) {
      pending.current = null;
      return;
    }
    if (matchKey === previousMatch.current) return;
    previousMatch.current = matchKey;
    const targetPage = Math.floor(currentMatch.itemIndex / BLOCKS_PER_PAGE);
    const targetIndex = currentMatch.itemIndex % BLOCKS_PER_PAGE;
    if (targetPage !== currentPage) {
      offset.current = 0;
      pending.current = targetIndex;
      setPage(targetPage);
    } else jump(targetIndex);
  }, [enabled, currentMatch, matchKey, jump, currentPage]);
  const failedJump = useCallback((info: { index: number; averageItemLength: number }) => {
    if (pending.current !== info.index) return;
    list.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
  }, []);
  const contentChanged = useCallback(() => {
    if (pending.current !== null) {
      const index = pending.current;
      pending.current = null;
      list.current?.scrollToIndex({ index, animated: false, viewPosition: 0.15 });
    }
  }, []);
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (enabled) offset.current = event.nativeEvent.contentOffset.y;
    },
    [enabled],
  );
  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<AppleTextBlock>) => (
      <View style={styles.block(maxWidth)}>
        <ReaderMarkedText
          text={item.text}
          marks={marks.get(String(item.index))}
          style={styles.text(scale, line)}
        />
      </View>
    ),
    [marks, maxWidth, scale, line],
  );
  if (!enabled) return null;
  return (
    <View style={styles.root} {...keys}>
      <ReaderHeader
        format={format}
        fidelityKind="text-only"
        fidelityDetails={appleText(t, "apple.text")}
        disclosure={disclosure}
        tools={tools}
        more={more}
      />
      {find.open ? (
        <ReaderFindBar
          query={find.query}
          onChangeQuery={find.setQuery}
          current={find.current}
          total={find.total}
          limited={find.limited}
          truncated={find.truncated}
          scanning={find.scanning}
          progress={find.progress}
          failed={find.failed}
          onRetry={find.retry}
          onNext={find.next}
          onPrevious={find.previous}
          onClose={closeFind}
        />
      ) : null}
      <Text style={styles.notice} accessibilityLiveRegion="polite">
        {hideDuplicates
          ? appleText(t, "apple.duplicates.status", { hidden: paragraphs.length - blocks.length })
          : appleText(t, "apple.blocks", { count: blocks.length })}
      </Text>
      <FlatList
        ref={list}
        key={currentPage}
        data={shown}
        keyExtractor={keyOf}
        renderItem={renderItem}
        testID="apple-text-scroll"
        style={styles.root}
        initialNumToRender={20}
        maxToRenderPerBatch={20}
        windowSize={5}
        onScroll={onScroll}
        scrollEventThrottle={32}
        onScrollToIndexFailed={failedJump}
        onContentSizeChange={contentChanged}
        keyboardShouldPersistTaps="handled"
      />
      {pages > 1 ? (
        <View style={styles.pager}>
          <Button
            size="md"
            variant="ghost"
            accessibilityLabel={appleText(t, "apple.page.previous")}
            disabled={currentPage === 0}
            onPress={previousPage}
          >
            {appleText(t, "apple.page.previousShort")}
          </Button>
          <Text style={styles.notice} accessibilityLiveRegion="polite">
            {appleText(t, "apple.page.position", {
              start: currentPage * BLOCKS_PER_PAGE + 1,
              end: Math.min(blocks.length, (currentPage + 1) * BLOCKS_PER_PAGE),
              total: blocks.length,
            })}
          </Text>
          <Button
            size="md"
            variant="ghost"
            accessibilityLabel={appleText(t, "apple.page.next")}
            disabled={currentPage + 1 === pages}
            onPress={nextPage}
          >
            {appleText(t, "apple.page.nextShort")}
          </Button>
        </View>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, minWidth: 0 },
  pager: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
  block: (maxWidth: number) => ({
    width: "100%" as const,
    maxWidth,
    alignSelf: "center" as const,
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[2],
  }),
  text: (scale: number, line: number) => ({
    color: theme.colors.foreground,
    fontSize: theme.fontSize.content * scale,
    lineHeight: theme.fontSize.content * scale * line,
  }),
  notice: {
    padding: theme.spacing[2],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
