// Public entry for shared reader chrome. Readers and hosts import only from here.
export { ReaderHeader, ReaderToolbar } from "./toolbar";
export { ReaderMoreMenu } from "./more-menu";
export { ReaderFidelityChip, ReaderFidelityNotice } from "./fidelity-chip";
export { fidelityDescriptor, type ReaderFidelityKind, type ReaderFidelityTone } from "./fidelity";
export { ReaderStatusView } from "./status-view";
export { statusPresentation, type ReaderStatusKind } from "./status";
export { ReaderFindBar, type ReaderFindBarProps } from "./find-bar";
export { useReaderFind, type ReaderFindOptions } from "./use-reader-find";
export {
  FIND_BLOCK_MAX,
  FIND_LIMIT,
  FIND_QUERY_MAX,
  clampFindLimit,
  findInText,
  matchSnippet,
  matchesForItem,
  retainOrdinal,
  scanSource,
  scanTexts,
  stepMatch,
  type FindMatch,
  type FindScanOptions,
  type FindScanResult,
  type FindSource,
} from "./find-model";
export { foldText } from "./text-fold";
export {
  findReducer,
  findView,
  INITIAL_FIND_STATE,
  type FindState,
  type FindView,
} from "./find-state";
export { ReaderOutlineList, ReaderOutlineRail, ReaderOutlineSheetButton } from "./outline";
export { filterOutline, type ReaderOutlineItem } from "./outline-model";
export { ReaderTextSizeMenu } from "./text-size-menu";
export {
  DEFAULT_READER_PREFERENCES,
  LINE_SPACINGS,
  READING_WIDTHS,
  TEXT_SCALES,
  readerFontSize,
  readerLineFactor,
  readerTextScale,
  readerLineHeight,
  readerMaxWidth,
  textScalePercent,
  type LineSpacing,
  type ReaderPreferences,
  type ReadingWidth,
} from "./preferences";
export {
  ReaderChromeProvider,
  ReaderPreferencesProvider,
  useReaderChrome,
  useReaderPreferences,
  type ReaderChromeValue,
  type ReaderPreferencesApi,
} from "./context";
export { ReaderCopyButton } from "./copy-button";
export { ReaderMarkedText } from "./marked-text";
export { ReaderFindToggle } from "./find-toggle";
export { markedSegments, type MarkRange, type MarkedSegment } from "./marked-segments";
export { findStatus, type FindStatus, type FindStatusInput } from "./find-status";
export {
  COPY_LIMIT_CHARS,
  boundCopyText,
  copyReaderText,
  type CopyDeps,
  type CopyOutcome,
} from "./copy";
export { useCopyAction } from "./use-copy-action";
export { readerKeyAction, type ReaderKeyAction, type ReaderKeyEventLike } from "./keys";
export { useReaderKeyProps } from "./use-reader-keys";
export { useReaderPaneWidth } from "./use-pane-width";
export { READER_WIDE_MIN_WIDTH, readerLayoutTier, type ReaderLayoutTier } from "./layout";
export { formatReaderSize } from "./size";
export {
  READER_CHROME_STRINGS,
  createStrings,
  readerText,
  type ReaderChromeStringKey,
  type Translate,
} from "./strings";
