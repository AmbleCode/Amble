import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import {
  StyleSheet,
  withUnistyles,
  UnistylesRuntime as imperativeUnistylesRuntime,
} from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { useReaderSource } from "@/features/file-previews/archive-preview";
import type { ReaderSource } from "@/features/file-previews/archive-preview";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useTranslation } from "react-i18next";
import { BookChrome } from "./book-chrome";
import {
  ReaderOutlineRail,
  useReaderPaneWidth,
  ReaderHeader,
  ReaderTextSizeMenu,
  ReaderFindToggle,
  ReaderOutlineSheetButton,
  ReaderMarkedText,
  useReaderFind,
  useReaderPreferences,
  readerTextScale,
  readerLineFactor,
  readerMaxWidth,
  useReaderKeyProps,
  type FindMatch,
} from "@/features/file-previews/reader-chrome";
import {
  createViewportState,
  type ViewportState,
} from "@/features/file-previews/office-preview/surfaces/index";
import { disposePublicationLayout } from "./layout/render";
import { chapterSearchSource, chapterMarks } from "./search";
import { LayoutView } from "./layout/layout-view";
import { PresentationToggle, type BookPresentation } from "./layout/presentation-toggle";
import { removedTotal, summarizeLosses } from "./layout/summary";
import { useChapterLayout, type LayoutState } from "./layout/use-chapter-layout";
import { ebookText } from "./strings";
import type { EbookBlock, EbookChapter, EbookModel } from "./model";
const ThemedSpinner = withUnistyles(LoadingSpinner);
const spinnerColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
export interface EbookPreviewProps {
  bytes: Uint8Array;
  fileName: string;
  enabled?: boolean;
}
interface Navigation {
  rail?: boolean;
  index: number;
  scroll: { offset: number; findTarget?: string };
}
interface ReadingBlock extends EbookBlock {
  id: string;
}
function message(error: unknown) {
  return error instanceof Error && "code" in error
    ? `${error.message} (${String(error.code)})`
    : "Unable to read this book. (EPUB_PREVIEW_FAILED)";
}
function EbookStatus({ text, error = false }: { text: string; error?: boolean }) {
  return (
    <View style={styles.center}>
      {!error && (
        <ThemedSpinner
          color={imperativeUnistylesRuntime.getTheme().colors.foregroundMuted}
          uniProps={spinnerColor}
        />
      )}
      <Text
        accessibilityRole={error ? "alert" : undefined}
        style={error ? styles.text : styles.muted}
      >
        {text}
      </Text>
    </View>
  );
}
export function EbookPreview({ bytes, fileName, enabled = true }: EbookPreviewProps) {
  const { t } = useTranslation();
  const source = useReaderSource(bytes, fileName);
  const id = useId();
  const sourceIdentity = useRef({ source, version: 0 });
  if (sourceIdentity.current.source !== source)
    sourceIdentity.current = { source, version: sourceIdentity.current.version + 1 };
  const version = sourceIdentity.current.version;
  const retained = useMemo(
    () => ({
      source,
      positions: createViewportState(),
      reading: new Map<number, Navigation["scroll"]>(),
      alive: true,
      id: `epub-${id}-${version}`,
    }),
    [source, id, version],
  );
  const currentRetained = useRef(retained);
  currentRetained.current = retained;
  const isCurrent = useCallback(
    () => currentRetained.current === retained && retained.alive,
    [retained],
  );
  useEffect(() => {
    retained.alive = true;
    return () => {
      retained.alive = false;
      retained.positions.clear();
      retained.reading.clear();
    };
  }, [retained]);
  const [load, setLoad] = useState<{ source: ReaderSource; model?: EbookModel; error?: string }>();
  const [navigation, setNavigation] = useState<{ source: ReaderSource; value: Navigation }>(() => ({
    source,
    value: { index: 0, scroll: { offset: 0 } },
  }));
  if (navigation.source !== source)
    setNavigation({ source, value: { index: 0, scroll: { offset: 0 } } });
  if (navigation.source === source)
    retained.reading.set(navigation.value.index, navigation.value.scroll);
  const select = useCallback(
    (index: number) =>
      setNavigation((previous) =>
        previous.source === source && previous.value.index !== index && index >= 0
          ? {
              source,
              value: {
                ...previous.value,
                index,
                scroll: retained.reading.get(index) ?? { offset: 0 },
              },
            }
          : previous,
      ),
    [source, retained],
  );
  const chapters = load?.source === source ? load.model?.chapters : undefined;
  const toggleRail = useCallback(
    () =>
      setNavigation((previous) =>
        previous.source === source
          ? { ...previous, value: { ...previous.value, rail: !previous.value.rail } }
          : previous,
      ),
    [source],
  );
  const [wholeBook, setWholeBook] = useState(false);
  const [presentation, setPresentation] = useState<BookPresentation>("layout");
  const toggleScope = useCallback(() => setWholeBook((value) => !value), []);
  const selectedChapter = wholeBook ? undefined : chapters?.[navigation.value.index];
  const searchSource = useMemo(
    () => (chapters ? chapterSearchSource(selectedChapter ? [selectedChapter] : chapters) : null),
    [chapters, selectedChapter],
  );
  const find = useReaderFind({ source: searchSource, enabled });
  const { setQuery, closeFind } = find;
  useEffect(() => {
    setQuery("");
    closeFind();
    setWholeBook(false);
    setPresentation("layout");
  }, [source, setQuery, closeFind]);
  const actualModel = load?.source === source ? load.model : undefined;
  useEffect(() => {
    if (actualModel) return () => disposePublicationLayout(actualModel);
  }, [actualModel]);
  const alreadyLoaded = load?.source === source && !!load.model;
  useEffect(() => {
    if (!enabled || alreadyLoaded) return;
    let active = true;
    const controller = new AbortController();
    const isActive = () =>
      active && currentRetained.current === retained && !controller.signal.aborted;
    async function read() {
      try {
        const module = await import("./model");
        if (!isActive()) return;
        const model = await module.openEbook(source.bytes, { signal: controller.signal, isActive });
        if (isActive()) setLoad({ source, model });
      } catch (error) {
        if (active) setLoad({ source, error: message(error) });
      }
    }
    void read();
    return () => {
      active = false;
      controller.abort();
    };
  }, [source, enabled, alreadyLoaded, retained]);
  if (!enabled && !actualModel) return null;
  if (!load || load.source !== source)
    return (
      <View style={styles.root}>
        <ReaderHeader format="EPUB" />
        <EbookStatus text={ebookText(t, "ebook.loading")} />
      </View>
    );
  if (!load.model)
    return (
      <View style={styles.root}>
        <ReaderHeader format="EPUB" />
        <EbookStatus text={load.error || "Unable to read this book."} error />
      </View>
    );
  return (
    <BookContents
      key={retained.id}
      enabled={enabled}
      retained={retained}
      isCurrent={isCurrent}
      model={load.model}
      fileName={fileName}
      navigation={navigation.value}
      select={select}
      find={find}
      wholeBook={wholeBook}
      toggleScope={toggleScope}
      toggleRail={toggleRail}
      presentation={presentation}
      setPresentation={setPresentation}
    />
  );
}
function BookContents({
  model,
  fileName,
  navigation,
  select,
  find,
  wholeBook,
  toggleScope,
  toggleRail,
  presentation,
  setPresentation,
  enabled,
  retained,
  isCurrent,
}: {
  enabled: boolean;
  retained: { positions: ViewportState; id: string };
  isCurrent(): boolean;
  presentation: BookPresentation;
  setPresentation(next: BookPresentation): void;
  toggleRail(): void;
  find: ReturnType<typeof useReaderFind>;
  wholeBook: boolean;
  toggleScope(): void;
  model: EbookModel;
  fileName: string;
  navigation: Navigation;
  select(index: number): void;
}) {
  const { t } = useTranslation();
  const text = useCallback((key: Parameters<typeof ebookText>[1]) => ebookText(t, key), [t]);
  const items = useMemo(
    () => model.chapters.map((chapter) => ({ id: chapter.id, label: chapter.label })),
    [model],
  );
  const { openFind, closeFind } = find;
  const effectivePresentation = find.open ? "reading" : presentation;
  // Find temporarily shows Reading without resetting the chosen presentation.
  const findInReading = useCallback(() => {
    openFind();
  }, [openFind]);
  const choosePresentation = useCallback(
    (next: BookPresentation) => {
      if (next === "layout") closeFind();
      setPresentation(next);
    },
    [closeFind, setPresentation],
  );
  const keyProps = useReaderKeyProps((action) => {
    if (action === "find") {
      findInReading();
      return true;
    }
    return false;
  });
  const layoutEnabled = enabled && effectivePresentation === "layout";
  const layout = useChapterLayout(model, model.chapters[navigation.index], layoutEnabled);
  const layoutNotes = useMemo(() => layoutDetails(layout.state, t), [layout.state, t]);
  const pane = useReaderPaneWidth();
  const railState = useMemo(() => ({ selected: !!navigation.rail }), [navigation.rail]);
  const index = navigation.index;
  useEffect(() => {
    const id = find.currentMatch?.itemId;
    const target = model.chapters.findIndex((chapter) => chapter.id === id);
    if (wholeBook && target >= 0) select(target);
  }, [find.currentMatch?.itemId, wholeBook, model, select]);
  const previous = useCallback(() => select(index - 1), [select, index]);
  const next = useCallback(() => select(index + 1), [select, index]);
  const selectChapter = useCallback(
    (id: string) => {
      const selected = model.chapters.findIndex((chapter) => chapter.id === id);
      if (selected >= 0) select(selected);
    },
    [model, select],
  );
  const footer = useMemo(
    () => (
      <View style={styles.navigation}>
        <Button
          size="sm"
          variant="ghost"
          accessibilityLabel={text("ebook.previousChapter")}
          disabled={!index}
          onPress={previous}
        >
          {text("ebook.previous")}
        </Button>
        <Text style={styles.muted}>
          {index + 1} / {model.chapters.length}
        </Text>
        <Button
          size="sm"
          variant="ghost"
          accessibilityLabel={text("ebook.nextChapter")}
          disabled={index === model.chapters.length - 1}
          onPress={next}
        >
          {text("ebook.next")}
        </Button>
      </View>
    ),
    [index, model.chapters.length, next, previous, text],
  );
  const showReading = useCallback(() => setPresentation("reading"), [setPresentation]);
  const tools = (
    <>
      <PresentationToggle value={effectivePresentation} onChange={choosePresentation} />
      <ReaderOutlineSheetButton
        items={items}
        selectedId={model.chapters[index].id}
        onSelect={selectChapter}
        title={text("ebook.contents")}
      />
      <ReaderFindToggle open={find.open} onToggle={find.open ? closeFind : findInReading} />
      {effectivePresentation === "reading" ? <ReaderTextSizeMenu showWidth /> : null}
      {pane.width >= 1000 ? (
        <Button variant="ghost" size="sm" accessibilityState={railState} onPress={toggleRail}>
          {text("ebook.rail")}
        </Button>
      ) : null}
    </>
  );
  const [contentWidth, setContentWidth] = useState(0);
  const onContentLayout = useCallback(
    (event: import("react-native").LayoutChangeEvent) => {
      if (layoutEnabled && event.nativeEvent.layout.width > 0)
        setContentWidth(Math.round(event.nativeEvent.layout.width));
    },
    [layoutEnabled],
  );
  const layoutProps = {
    enabled: layoutEnabled,
    sourceId: `${retained.id}-chapter-${index}`,
    positions: retained.positions,
    isCurrent,
  };
  return (
    <View
      style={enabled ? styles.root : styles.hidden}
      testID={enabled ? "ebook-preview" : undefined}
      {...keyProps}
      onLayout={pane.onLayout}
    >
      {enabled ? (
        <BookChrome
          model={model}
          fileName={fileName}
          index={index}
          presentation={effectivePresentation}
          layoutNotes={layoutNotes}
          find={find}
          wholeBook={wholeBook}
          toggleScope={toggleScope}
          onSelect={selectChapter}
        >
          {tools}
        </BookChrome>
      ) : null}
      <View style={styles.body}>
        {enabled && pane.width >= 1000 && navigation.rail ? (
          <ReaderOutlineRail
            items={items}
            selectedId={model.chapters[index].id}
            onSelect={selectChapter}
            filterable
          />
        ) : null}
        <View
          key="layout"
          onLayout={onContentLayout}
          style={layoutEnabled ? styles.layoutColumn : styles.hidden}
        >
          <LayoutView
            state={layout.state}
            width={contentWidth || pane.width}
            onRetry={layout.retry}
            onUseReading={showReading}
            {...layoutProps}
          />
          {layoutEnabled ? footer : null}
        </View>
        {enabled && effectivePresentation === "reading" ? (
          <ChapterContent
            key={model.chapters[index].id}
            chapter={model.chapters[index]}
            scroll={navigation.scroll}
            matches={find.open ? find.matches : []}
            current={find.current}
            footer={footer}
          />
        ) : null}
      </View>
    </View>
  );
}
function layoutDetails(state: LayoutState, t: Parameters<typeof ebookText>[0]): string[] {
  const notes = [ebookText(t, "ebook.layoutFidelity")];
  if (state.status !== "ready") return notes;
  const lost = summarizeLosses(state.document.unsupported).map((item) =>
    ebookText(t, `ebook.loss.${item.category}` as Parameters<typeof ebookText>[1], {
      count: item.count,
    }),
  );
  if (lost.length) notes.push(ebookText(t, "ebook.layoutPartial", { items: lost.join(", ") }));
  const removed = removedTotal(state.document.removed);
  if (removed) notes.push(ebookText(t, "ebook.layoutRemoved", { count: removed }));
  return notes;
}
function contentHash(text: string) {
  let hash = 2166136261;
  for (const character of text) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(36);
}
function readingBlocks(blocks: EbookBlock[]): ReadingBlock[] {
  const repeats = new Map<string, number>();
  return blocks.map((block) => {
    const content = `${block.kind}:${contentHash(block.text)}`;
    const occurrence = (repeats.get(content) || 0) + 1;
    repeats.set(content, occurrence);
    return { kind: block.kind, text: block.text, id: `${content}:${occurrence}` };
  });
}
function ChapterContent({
  chapter,
  scroll,
  matches,
  current,
  footer,
}: {
  matches: FindMatch[];
  current: number;
  footer: import("react").ReactNode;
  chapter: EbookChapter;
  scroll: Navigation["scroll"];
}) {
  const { t } = useTranslation();
  const { preferences } = useReaderPreferences();
  const scrollView = useRef<ScrollView>(null),
    initialOffset = useRef(scroll.offset),
    restored = useRef(false);
  const restoreScroll = useCallback(() => {
    if (!restored.current) {
      restored.current = true;
      scrollView.current?.scrollTo({ y: initialOffset.current, animated: false });
    }
  }, []);
  const [load, setLoad] = useState<{
    chapter: EbookChapter;
    blocks?: ReadingBlock[];
    error?: string;
  }>();
  useEffect(() => {
    let active = true;
    async function read() {
      try {
        const blocks = readingBlocks(await chapter.read());
        if (active) setLoad({ chapter, blocks });
      } catch (error) {
        if (active) setLoad({ chapter, error: message(error) });
      }
    }
    void read();
    return () => {
      active = false;
    };
  }, [chapter]);
  const marks = useMemo(
    () => chapterMarks(load?.blocks ?? [], matches, chapter.id, current),
    [load?.blocks, matches, chapter.id, current],
  );
  const blockOffsets = useRef(new Map<number, number>());
  const targetIndex = marks.findIndex((block) => block.some((mark) => mark.current));
  const target = matches.find((match) => match.ordinal === current && match.itemId === chapter.id);
  const targetKey = target ? `${chapter.id}:${target.start}:${target.end}` : undefined;
  const revealMatch = useCallback(() => {
    const y = blockOffsets.current.get(targetIndex);
    if (restored.current && targetKey && y !== undefined && scroll.findTarget !== targetKey) {
      scroll.findTarget = targetKey;
      scrollView.current?.scrollTo({ y, animated: false });
    }
  }, [targetIndex, targetKey, scroll]);
  useEffect(revealMatch, [revealMatch]);
  const onBlockOffset = useCallback(
    (index: number, y: number) => {
      blockOffsets.current.set(index, y);
      revealMatch();
    },
    [revealMatch],
  );
  const restoreAndReveal = useCallback(() => {
    restoreScroll();
    revealMatch();
  }, [restoreScroll, revealMatch]);
  const offset = useMemo(() => ({ x: 0, y: scroll.offset }), [scroll]);
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (restored.current || !initialOffset.current) {
        restored.current = true;
        scroll.offset = event.nativeEvent.contentOffset.y;
      }
    },
    [scroll],
  );
  if (!load || load.chapter !== chapter)
    return <EbookStatus text={ebookText(t, "ebook.chapterLoading")} />;
  if (load.error) return <EbookStatus text={load.error} error />;
  return (
    <ScrollView
      style={styles.scroll}
      ref={scrollView}
      testID="ebook-chapter-scroll"
      contentOffset={offset}
      onScroll={onScroll}
      scrollEventThrottle={32}
      onContentSizeChange={restoreAndReveal}
    >
      <View style={styles.page}>
        <View style={[styles.reading, { maxWidth: readerMaxWidth(preferences) }]}>
          {load.blocks!.map((block, blockIndex) => (
            <ReadingParagraph
              key={block.id}
              block={block}
              marks={marks[blockIndex]}
              index={blockIndex}
              scale={readerTextScale(preferences)}
              factor={readerLineFactor(preferences)}
              onOffset={onBlockOffset}
            />
          ))}
          {!load.blocks?.length ? (
            <Text style={styles.muted}>{ebookText(t, "ebook.empty")}</Text>
          ) : null}
          {footer}
        </View>
      </View>
    </ScrollView>
  );
}
function ReadingParagraph({
  block,
  marks,
  index,
  scale,
  factor,
  onOffset,
}: {
  block: ReadingBlock;
  marks: import("@/features/file-previews/reader-chrome").MarkRange[];
  index: number;
  scale: number;
  factor: number;
  onOffset(index: number, y: number): void;
}) {
  const layout = useCallback(
    (event: import("react-native").LayoutChangeEvent) =>
      onOffset(index, event.nativeEvent.layout.y),
    [index, onOffset],
  );
  const ranges = useMemo(
    () =>
      block.kind === "list"
        ? marks.map((mark) => ({ ...mark, start: mark.start + 2, end: mark.end + 2 }))
        : marks,
    [block.kind, marks],
  );
  return (
    <View onLayout={layout}>
      <ReaderMarkedText
        text={block.kind === "list" ? `• ${block.text}` : block.text}
        marks={ranges}
        accessibilityRole={block.kind === "heading" ? "header" : undefined}
        style={[
          styles.paragraph(scale, factor),
          block.kind === "heading" && styles.heading(scale, factor),
          block.kind === "pre" && styles.pre,
        ]}
      />
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  hidden: {
    position: "absolute",
    width: 0,
    height: 0,
    overflow: "hidden",
    pointerEvents: "none",
    opacity: 0,
  },
  root: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
  header: {
    padding: theme.spacing[4],
    gap: theme.spacing[1],
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.xl },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  navigation: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: theme.spacing[3],
    gap: theme.spacing[2],
  },
  chapterPicker: { flex: 1, minWidth: 0 },
  body: { flex: 1, minHeight: 0, flexDirection: "row" },
  layoutColumn: { flex: 1, minWidth: 0, minHeight: 0 },
  scroll: { flex: 1, minWidth: 0 },
  chapters: { flexGrow: 0, maxHeight: 64 },
  chapterItems: {
    flexDirection: "row",
    paddingHorizontal: theme.spacing[3],
    paddingBottom: theme.spacing[2],
    gap: theme.spacing[1],
  },
  page: { padding: theme.spacing[4], alignItems: "center" },
  reading: { width: "100%", maxWidth: 720, gap: theme.spacing[4] },
  paragraph: (scale: number, factor: number) => ({
    color: theme.colors.foreground,
    fontSize: theme.fontSize.content * scale,
    lineHeight: theme.fontSize.content * scale * factor,
  }),
  heading: (scale: number, factor: number) => ({
    fontSize: theme.fontSize["2xl"] * scale,
    lineHeight: theme.fontSize["2xl"] * scale * factor,
  }),
  pre: { fontFamily: theme.fontFamily.mono },
  center: {
    flex: 1,
    padding: theme.spacing[4],
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
  },
}));
