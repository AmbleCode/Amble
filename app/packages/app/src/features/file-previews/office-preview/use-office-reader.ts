import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ScrollView } from "react-native";
import { useReaderFind } from "@/features/file-previews/reader-chrome";
import { marksForPage, officeFindItems, officeFindSource, pageText } from "./find";
import type { OfficeDocument } from "./model";
import type { TableFocus } from "./table-view";
import {
  PART_SIZE,
  blockIndexOfHeading,
  documentOutline,
  partCount,
  partOfBlock,
  slideOutline,
} from "./outline";

export const noun = (result: OfficeDocument) => (result.format === "PPT" ? "section" : "slide");

/**
 * All Office reader state in one place: slide and part, find (and where its marks fall),
 * scroll targets and the retained scroll offset. The owner mounts this once per document,
 * so selection, query and offset survive hide/show; changed bytes remount it.
 */
export function useOfficeReader(result: OfficeDocument, enabled: boolean) {
  const [slide, setSlide] = useState(0);
  const [part, setPart] = useState(0);
  const [outlineId, setOutlineId] = useState<string | undefined>();
  const [disclosed, setDisclosed] = useState(false);
  const [tables, setTables] = useState<Record<string, TableFocus>>({});
  const scroller = useRef<ScrollView>(null);
  const pending = useRef<{ view: string; block: number } | null>(null);
  const blockY = useRef(new Map<string, number>());
  const viewKey = `${slide}:${part}`;
  const viewKeyRef = useRef(viewKey);
  viewKeyRef.current = viewKey;
  const offset = useRef({ view: viewKey, y: 0 });

  const page = result.pages[slide];
  const parts = partCount(page.blocks.length);
  const items = useMemo(() => officeFindItems(result.pages), [result]);
  const source = useMemo(() => officeFindSource(items), [items]);
  const find = useReaderFind({ source, enabled });
  const { matches: findMatches, current: findCurrent } = find;
  const marks = useMemo(
    () => marksForPage(findMatches, items, slide, findCurrent),
    [findMatches, findCurrent, items, slide],
  );
  const outline = useMemo(
    () =>
      result.presentation ? slideOutline(result.pages, noun(result)) : documentOutline(page.blocks),
    [result, page],
  );

  const scrollToBlock = useCallback((view: string, block: number) => {
    const y = blockY.current.get(`${view}:${block}`);
    if (y === undefined || viewKeyRef.current !== view) {
      pending.current = { view, block };
      return;
    }
    pending.current = null;
    offset.current = { view, y: Math.max(0, y - 16) };
    scroller.current?.scrollTo({ y: Math.max(0, y - 16), animated: false });
  }, []);
  const onBlockLayout = useCallback(
    (block: number, y: number) => {
      const view = viewKey;
      if (viewKeyRef.current !== view) return;
      blockY.current.set(`${view}:${block}`, y);
      const wanted = pending.current;
      if (wanted && wanted.view === view && wanted.block === block) scrollToBlock(view, block);
    },
    [scrollToBlock, viewKey],
  );

  const currentMatch = find.currentMatch;
  const matchKey = currentMatch ? `${currentMatch.itemId}:${currentMatch.start}` : null;
  const previousMatch = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled) {
      pending.current = null;
      return;
    }
    pending.current = null;
    const item = currentMatch ? items[currentMatch.itemIndex] : undefined;
    if (!item) return;
    if (matchKey === previousMatch.current) return;
    previousMatch.current = matchKey;
    const nextPart = partOfBlock(item.block);
    setSlide(item.page);
    setPart(nextPart);
    scrollToBlock(`${item.page}:${nextPart}`, item.block);
  }, [currentMatch, matchKey, items, scrollToBlock, enabled]);

  const goToSlide = useCallback(
    (index: number) => {
      pending.current = null;
      const next = Math.min(result.pages.length - 1, Math.max(0, index));
      setSlide(next);
      setPart(0);
      setOutlineId(String(next));
    },
    [result.pages.length],
  );
  const goToPart = useCallback(
    (index: number) => {
      pending.current = null;
      setPart(Math.min(parts - 1, Math.max(0, index)));
    },
    [parts],
  );
  const selectOutline = useCallback(
    (id: string) => {
      if (result.presentation) {
        goToSlide(Number(id));
        return;
      }
      const block = blockIndexOfHeading(id);
      if (block === null) return;
      const nextPart = partOfBlock(block);
      setOutlineId(id);
      setPart(nextPart);
      scrollToBlock(`${slide}:${nextPart}`, block);
    },
    [result.presentation, goToSlide, scrollToBlock, slide],
  );

  const onScroll = useCallback((y: number) => {
    offset.current = { view: viewKeyRef.current, y };
  }, []);
  const onPagination = useCallback(
    (block: number, position: TableFocus) => {
      const key = `${slide}:${block}`;
      setTables((current) => ({ ...current, [key]: position }));
    },
    [slide],
  );
  // Recomputed when the view changes or the reader is shown again.
  const restoreOffset = useMemo(
    () => ({ x: 0, y: enabled && offset.current.view === viewKey ? offset.current.y : 0 }),
    [viewKey, enabled],
  );
  const toggleDisclosure = useCallback(() => setDisclosed((open) => !open), []);
  const disclosure = useMemo(
    () => ({ expanded: disclosed, onToggle: toggleDisclosure }),
    [disclosed, toggleDisclosure],
  );

  const getCopyText = useCallback(
    () => pageText(result.presentation ? page.blocks : result.pages[0].blocks),
    [result, page],
  );

  return {
    items,
    slide,
    part,
    parts,
    page,
    shown: page.blocks.slice(part * PART_SIZE, (part + 1) * PART_SIZE),
    firstShown: part * PART_SIZE,
    find,
    marks,
    outline,
    outlineId: outlineId ?? (result.presentation ? String(slide) : undefined),
    disclosure,
    scroller,
    viewKey,
    restoreOffset,
    goToSlide,
    goToPart,
    selectOutline,
    onBlockLayout,
    onScroll,
    getCopyText,
    tables,
    onPagination,
  };
}
