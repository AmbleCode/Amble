import { memo, useCallback, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { isNative } from "@/constants/platform";
import {
  ReaderCopyButton,
  ReaderFindBar,
  ReaderFindToggle,
  ReaderHeader,
  ReaderOutlineRail,
  ReaderOutlineSheetButton,
  ReaderTextSizeMenu,
  readerLineFactor,
  readerMaxWidth,
  readerTextScale,
  useReaderKeyProps,
  useReaderPaneWidth,
  useReaderPreferences,
  ReaderStatusView,
  type ReaderFidelityKind,
  type ReaderKeyAction,
} from "@/features/file-previews/reader-chrome";
import { OfficeBlockView } from "./block-view";
import { officeKeyEffect } from "./keys";
import type { OfficeDocument, OfficeReadError } from "./model";
import { officeText, type OfficeText } from "./strings";
import { slideNeedsFallbackTitle } from "./outline";
import { noun, useOfficeReader } from "./use-office-reader";
import type { TableFocus } from "./table-view";
import { OfficeLayoutView } from "./layout/view";
import { createViewportState } from "./layout/viewport-state";

type OfficeReader = ReturnType<typeof useOfficeReader>;
const DEFAULT_TABLE_PAGE = { row: 0, column: 0 };

function fidelityOf(result: OfficeDocument, text: OfficeText) {
  const legacy = result.format === "DOC" || result.format === "PPT";
  const caveats: Record<string, string> = {
    DOC: text("office.caveat.doc"),
    PPT: text("office.caveat.ppt"),
    ODP: text("office.caveat.odp"),
  };
  const lines = [
    ["DOCX", "PPTX", "ODT", "ODP", "RTF"].includes(result.format)
      ? text("office.reading.fidelity")
      : result.limitations,
    caveats[result.format],
  ].filter(Boolean);
  return { kind: (legacy ? "legacy-preview" : "content-preview") as ReaderFidelityKind, lines };
}

/** Find, text size, copy and (on compact panes) the outline sheet. */
const OfficeTools = memo(function OfficeTools({
  reader,
  result,
  compact,
  text,
  layout,
  layoutAvailable,
  onMode,
}: {
  reader: OfficeReader;
  result: OfficeDocument;
  compact: boolean;
  text: OfficeText;
  layout: boolean;
  layoutAvailable: boolean;
  onMode: (mode: "layout" | "reading") => void;
}) {
  const { find, outline, outlineId, selectOutline } = reader;
  const selectOutlineMode = useCallback(
    (id: string) => {
      if (layout && !result.presentation) onMode("reading");
      selectOutline(id);
    },
    [layout, result.presentation, onMode, selectOutline],
  );
  const { open, openFind, closeFind } = find;
  const toggleFind = useCallback(
    () => (open ? closeFind() : openFind()),
    [open, openFind, closeFind],
  );
  const copyLabel = text(copyKey(result));
  const showOutline =
    compact &&
    outline.length > (result.presentation ? 1 : 0) &&
    (!layout || result.format !== "PPT");
  const modes = useMemo(
    () => [
      { value: "layout" as const, label: text("office.view.layout") },
      { value: "reading" as const, label: text("office.view.reading") },
    ],
    [text],
  );
  let outlineTitle: "office.sections.title" | "office.slides.title" | "office.outline.title" =
    "office.outline.title";
  if (result.presentation)
    outlineTitle = noun(result) === "section" ? "office.sections.title" : "office.slides.title";
  return (
    <>
      {layoutAvailable ? (
        <SegmentedControl
          options={modes}
          value={layout ? "layout" : "reading"}
          onValueChange={onMode}
          size={isNative ? "md" : "sm"}
        />
      ) : null}
      {showOutline ? (
        <ReaderOutlineSheetButton
          items={outline}
          selectedId={outlineId}
          onSelect={selectOutlineMode}
          title={text(outlineTitle)}
          filterable={!result.presentation}
        />
      ) : null}
      <ReaderFindToggle open={find.open} onToggle={toggleFind} />
      {!layout ? <ReaderTextSizeMenu showWidth={!result.presentation} /> : null}
      {!layout || result.format !== "PPT" ? (
        <ReaderCopyButton getText={reader.getCopyText} label={copyLabel} />
      ) : null}
    </>
  );
});

function SlideBar({
  reader,
  result,
  text,
}: {
  reader: OfficeReader;
  result: OfficeDocument;
  text: OfficeText;
}) {
  const { slide, goToSlide } = reader;
  const section = noun(result) === "section";
  const previous = useCallback(() => goToSlide(slide - 1), [goToSlide, slide]);
  const next = useCallback(() => goToSlide(slide + 1), [goToSlide, slide]);
  return (
    <View style={styles.slideBar}>
      <Button
        size="md"
        variant="ghost"
        accessibilityLabel={text(section ? "office.section.previous" : "office.slide.previous")}
        disabled={slide === 0}
        onPress={previous}
      >
        {text("office.slide.previousShort")}
      </Button>
      <Text accessibilityLiveRegion="polite" style={styles.position}>
        {text("office.slide.position", { current: slide + 1, total: result.pages.length })}
      </Text>
      <Button
        size="md"
        variant="ghost"
        accessibilityLabel={text(section ? "office.section.next" : "office.slide.next")}
        disabled={slide + 1 === result.pages.length}
        onPress={next}
      >
        {text("office.slide.nextShort")}
      </Button>
    </View>
  );
}

const SlideChip = memo(function SlideChip({
  index,
  selected,
  label,
  onSelect,
}: {
  index: number;
  selected: boolean;
  label: string;
  onSelect: (index: number) => void;
}) {
  const select = useCallback(() => onSelect(index), [index, onSelect]);
  const state = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      size="md"
      variant={selected ? "secondary" : "ghost"}
      onPress={select}
      accessibilityLabel={label}
      accessibilityState={state}
    >
      {index + 1}
    </Button>
  );
});

function SlideStrip({
  reader,
  result,
  text,
}: {
  reader: OfficeReader;
  result: OfficeDocument;
  text: OfficeText;
}) {
  const label = text(noun(result) === "section" ? "office.noun.section" : "office.noun.slide");
  return (
    <ScrollView horizontal style={styles.strip} contentContainerStyle={styles.stripContent}>
      {reader.outline.map((item, index) => (
        <SlideChip
          key={item.id}
          index={index}
          selected={reader.slide === index}
          label={`${label} ${index + 1}: ${item.label}`}
          onSelect={reader.goToSlide}
        />
      ))}
    </ScrollView>
  );
}

function PartPager({ reader, text }: { reader: OfficeReader; text: OfficeText }) {
  const { part, parts, goToPart } = reader;
  const previous = useCallback(() => goToPart(part - 1), [goToPart, part]);
  const next = useCallback(() => goToPart(part + 1), [goToPart, part]);
  return (
    <View style={styles.partPager}>
      <Button
        size="md"
        variant="ghost"
        accessibilityLabel={text("office.part.previous")}
        disabled={part === 0}
        onPress={previous}
      >
        {text("office.slide.previousShort")}
      </Button>
      <Text accessibilityLiveRegion="polite" style={styles.position}>
        {text("office.part.label", { current: part + 1, total: parts })}
      </Text>
      <Button
        size="md"
        variant="ghost"
        accessibilityLabel={text("office.part.next")}
        disabled={part + 1 === parts}
        onPress={next}
      >
        {text("office.slide.nextShort")}
      </Button>
    </View>
  );
}

function copyKey(
  result: OfficeDocument,
): "office.copy.slide" | "office.copy.section" | "office.copy.document" {
  if (!result.presentation) return "office.copy.document";
  return noun(result) === "slide" ? "office.copy.slide" : "office.copy.section";
}

function emptyKey(
  result: OfficeDocument,
): "office.empty.slide" | "office.empty.section" | "office.empty.document" {
  if (!result.presentation) return "office.empty.document";
  return noun(result) === "slide" ? "office.empty.slide" : "office.empty.section";
}

function focusFor(reader: OfficeReader): { block: number; focus: TableFocus } | null {
  const match = reader.find.currentMatch;
  const item = match ? reader.items[match.itemIndex] : undefined;
  return item?.cell ? { block: item.block, focus: item.cell } : null;
}

/** The loaded Office document: header, find, outline, content and pagers. */
export function OfficeReaderBody({
  result,
  enabled,
  bytes,
  readingError,
}: {
  result: OfficeDocument;
  enabled: boolean;
  bytes: Uint8Array;
  readingError?: OfficeReadError;
}) {
  const { t } = useTranslation();
  const text = useMemo<OfficeText>(() => (key, values) => officeText(t, key, values), [t]);
  const reader = useOfficeReader(result, enabled);
  const viewportState = useOfficeViewportPositions(bytes, result.format);
  const layoutAvailable = ["DOCX", "PPTX", "ODT", "ODP", "RTF", "DOC", "PPT"].includes(
    result.format,
  );
  const [mode, setMode] = useState<"layout" | "reading">(layoutAvailable ? "layout" : "reading");
  const showLayout = mode === "layout" && !reader.find.open;
  const [layoutSlide, setLayoutSlide] = useState(0);
  const [layoutPages, setLayoutPages] = useState<number | null>(null);
  const legacyPresentation = showLayout && result.format === "PPT";
  const rememberPages = useCallback((pages: number) => {
    setLayoutPages(pages);
    setLayoutSlide((current) => Math.min(current, pages - 1));
  }, []);
  const onMode = useCallback(
    (value: "layout" | "reading") => {
      setMode(value);
      if (value === "layout") reader.find.closeFind();
    },
    [reader.find],
  );
  const prefs = useReaderPreferences();
  const pane = useReaderPaneWidth();
  const { find, parts, slide, part } = reader;
  const compact = pane.tier === "compact";
  const fidelity = useMemo(
    () =>
      showLayout
        ? { kind: "content-preview" as ReaderFidelityKind, lines: [text("office.layout.fidelity")] }
        : fidelityOf(result, text),
    [result, text, showLayout],
  );

  const onKey = useCallback(
    (action: ReaderKeyAction) => {
      const effect = officeKeyEffect(action, {
        presentation: result.presentation,
        slide: legacyPresentation ? layoutSlide : slide,
        slides: legacyPresentation ? Math.max(1, Number(layoutPages)) : result.pages.length,
        part,
        parts,
        findOpen: find.open,
      });
      if (!effect) return false;
      if (showLayout && effect.type === "part") return false;
      if (effect.type === "open-find") find.openFind();
      else if (effect.type === "close-find") find.closeFind();
      else if (effect.type === "slide") {
        if (legacyPresentation) setLayoutSlide(effect.index);
        else reader.goToSlide(effect.index);
      } else reader.goToPart(effect.index);
      return true;
    },
    [
      result,
      slide,
      part,
      parts,
      find,
      reader,
      showLayout,
      legacyPresentation,
      layoutSlide,
      layoutPages,
    ],
  );
  const keyProps = useReaderKeyProps(onKey);
  const tools = useMemo(
    () => (
      <OfficeTools
        reader={reader}
        result={result}
        compact={compact}
        text={text}
        layout={showLayout}
        layoutAvailable={layoutAvailable}
        onMode={onMode}
      />
    ),
    [reader, result, compact, text, showLayout, layoutAvailable, onMode],
  );

  const railItems = reader.outline.length > (result.presentation ? 1 : 0);
  return (
    <View {...keyProps} style={styles.root} onLayout={pane.onLayout} testID="office-preview">
      {enabled ? (
        <ReaderHeader
          format={result.format}
          fidelityKind={fidelity.kind}
          fidelityDetails={fidelity.lines}
          disclosure={reader.disclosure}
          tools={tools}
        />
      ) : null}
      {enabled && find.open ? (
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
          onClose={find.closeFind}
        />
      ) : null}
      <View style={styles.main}>
        {enabled && !showLayout && !compact && railItems ? (
          <ReaderOutlineRail
            items={reader.outline}
            selectedId={reader.outlineId}
            onSelect={reader.selectOutline}
            filterable={!result.presentation}
          />
        ) : null}
        <View style={styles.column}>
          <PresentationChrome
            enabled={enabled}
            compact={compact}
            reader={reader}
            result={result}
            text={text}
            legacyLayout={legacyPresentation}
            layoutSlide={layoutSlide}
            layoutPages={layoutPages}
            onLayoutSlide={setLayoutSlide}
          />
          {layoutAvailable ? (
            <OfficeLayoutView
              bytes={bytes}
              format={result.format}
              slide={result.format === "PPT" ? layoutSlide : slide}
              enabled={enabled && showLayout}
              viewportState={viewportState}
              onPages={rememberPages}
            />
          ) : null}
          {enabled && !showLayout ? (
            <OfficeReadingPane
              result={result}
              reader={reader}
              preferences={prefs.preferences}
              text={text}
              readingError={readingError}
            />
          ) : null}
          {enabled && !showLayout && parts > 1 ? <PartPager reader={reader} text={text} /> : null}
        </View>
      </View>
    </View>
  );
}

function LegacyLayoutPager({
  slide,
  pages,
  onSelect,
  enabled,
  text,
}: {
  slide: number;
  pages: number | null;
  onSelect: (slide: number) => void;
  enabled: boolean;
  text: OfficeText;
}) {
  const previous = useCallback(() => onSelect(slide - 1), [onSelect, slide]);
  const next = useCallback(() => onSelect(slide + 1), [onSelect, slide]);
  if (!enabled) return null;
  return (
    <View style={styles.slideBar}>
      <Button
        variant="ghost"
        accessibilityLabel={text("office.slide.previous")}
        disabled={slide === 0 || pages === null}
        onPress={previous}
      >
        {text("office.slide.previousShort")}
      </Button>
      <Text accessibilityLiveRegion="polite" style={styles.position}>
        {pages === null
          ? text("office.loading")
          : text("office.slide.position", { current: slide + 1, total: pages })}
      </Text>
      <Button
        variant="ghost"
        accessibilityLabel={text("office.slide.next")}
        disabled={pages === null || slide + 1 >= pages}
        onPress={next}
      >
        {text("office.slide.nextShort")}
      </Button>
    </View>
  );
}

function useOfficeViewportPositions(bytes: Uint8Array, format: string) {
  const owner = useRef({ bytes, format, state: createViewportState() });
  if (owner.current.bytes !== bytes || owner.current.format !== format)
    owner.current = { bytes, format, state: createViewportState() };
  return owner.current.state;
}
function PresentationChrome({
  enabled,
  compact,
  reader,
  result,
  text,
  legacyLayout,
  layoutSlide,
  layoutPages,
  onLayoutSlide,
}: {
  enabled: boolean;
  compact: boolean;
  reader: OfficeReader;
  result: OfficeDocument;
  text: OfficeText;
  legacyLayout: boolean;
  layoutSlide: number;
  layoutPages: number | null;
  onLayoutSlide: (slide: number) => void;
}) {
  if (!enabled || !result.presentation) return null;
  if (legacyLayout)
    return (
      <LegacyLayoutPager
        slide={layoutSlide}
        pages={layoutPages}
        onSelect={onLayoutSlide}
        enabled={enabled}
        text={text}
      />
    );
  return (
    <>
      {compact && result.pages.length > 1 ? (
        <SlideStrip reader={reader} result={result} text={text} />
      ) : null}
      <SlideBar reader={reader} result={result} text={text} />
    </>
  );
}
function OfficeReadingPane({
  result,
  reader,
  preferences,
  text,
  readingError,
}: {
  result: OfficeDocument;
  reader: OfficeReader;
  preferences: ReturnType<typeof useReaderPreferences>["preferences"];
  text: OfficeText;
  readingError?: OfficeReadError;
}) {
  const { page, shown, firstShown, marks, slide } = reader;
  const scale = readerTextScale(preferences),
    lineFactor = readerLineFactor(preferences);
  const tableFocus = focusFor(reader);
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) =>
      reader.onScroll(event.nativeEvent.contentOffset.y),
    [reader],
  );
  if (readingError)
    return (
      <ReaderStatusView
        kind="failed"
        code={readingError.code}
        message={text("office.reading.unavailable")}
      />
    );
  return (
    <ScrollView
      key={reader.viewKey}
      ref={reader.scroller}
      style={styles.scroll}
      contentContainerStyle={styles.content(readerMaxWidth(preferences))}
      contentOffset={reader.restoreOffset}
      onScroll={onScroll}
      scrollEventThrottle={64}
      keyboardShouldPersistTaps="handled"
    >
      {result.presentation && slideNeedsFallbackTitle(page.blocks) ? (
        <Text accessibilityRole="header" style={styles.fallbackTitle}>
          {page.title}
        </Text>
      ) : null}
      {shown.map((block, i) => {
        const index = firstShown + i;
        return (
          <OfficeBlockView
            key={`block-${index}`}
            block={block}
            index={index}
            marks={marks.blocks.get(index)}
            cellMarks={marks.cells.get(index)}
            focus={tableFocus && tableFocus.block === index ? tableFocus.focus : null}
            scale={scale}
            lineFactor={lineFactor}
            text={text}
            onBlockLayout={reader.onBlockLayout}
            pagination={reader.tables[`${slide}:${index}`] ?? DEFAULT_TABLE_PAGE}
            onPagination={reader.onPagination}
          />
        );
      })}
      {!page.blocks.length ? <Text style={styles.muted}>{text(emptyKey(result))}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
  main: { flex: 1, minHeight: 0, flexDirection: "row" },
  column: { flex: 1, minWidth: 0, minHeight: 0 },
  scroll: { flex: 1 },
  strip: { flexGrow: 0, flexShrink: 0 },
  stripContent: { gap: theme.spacing[1], paddingHorizontal: theme.spacing[2] },
  content: (maxWidth: number) => ({
    padding: theme.spacing[4],
    gap: theme.spacing[3],
    width: "100%" as const,
    maxWidth,
    alignSelf: "center" as const,
  }),
  slideBar: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  partPager: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: theme.spacing[2],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
  position: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  fallbackTitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
}));
