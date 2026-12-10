import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { PaneFind, findShortcutPlatform, isFindShortcut, type PaneFindHandle } from "@/pane-find";
import { usePaneFocus } from "@/panels/pane-context";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { hasActiveOverlay } from "@/keyboard";
import { isImeComposingKeyboardEvent } from "@/utils/keyboard-ime";
import { buildFindPattern, findSpans } from "./pattern";

const BLOCK_TAGS = ["p", "pre", "li", "td", "th", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote"];
const BLOCKS = BLOCK_TAGS.flatMap((tag) => [tag, `[data-paseo-markdown-tag="${tag}"]`]).join(",");
const IGNORED =
  '[data-markdown-find-widget="true"], [aria-hidden="true"], button, svg, script, style';
const MAX_MATCHES = 1000;
const WIDGET_DATASET = { markdownFindWidget: "true" };
let nextHighlightId = 0;

function collectRanges(root: HTMLElement, query: string): Range[] {
  const pattern = buildFindPattern(query);
  if (!pattern) return [];
  const groups: Text[][] = [];
  let current: { block: Element; texts: Text[] } | undefined;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (node instanceof Element) {
      if (node.matches(BLOCKS)) current = undefined;
      continue;
    }
    if (!(node instanceof Text) || node.parentElement?.closest(IGNORED)) continue;
    const block = node.parentElement?.closest(BLOCKS) ?? root;
    if (current?.block !== block) {
      current = { block, texts: [] };
      groups.push(current.texts);
    }
    current.texts.push(node);
  }
  const ranges: Range[] = [];
  for (const texts of groups) {
    for (const span of findSpans(
      texts.map((text) => text.data),
      pattern,
    )) {
      const range = document.createRange();
      range.setStart(texts[span.startSlice], span.startOffset);
      range.setEnd(texts[span.endSlice], span.endOffset);
      ranges.push(range);
      if (ranges.length >= MAX_MATCHES) return ranges;
    }
  }
  return ranges;
}

/**
 * Find in the rendered Markdown preview. The matches are read from the text the page actually shows,
 * so they line up with what the person sees, and are highlighted without changing the document.
 */
export function MarkdownPreviewFind({ children }: { children: ReactElement }) {
  const { t } = useTranslation();
  const { isInteractive } = usePaneFocus();
  const active = useRetainedPanelActive();
  const root = useRef<HTMLDivElement>(null);
  const widget = useRef<PaneFindHandle>(null);
  const [name] = useState(() => `amble-md-find-${++nextHighlightId}`);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [ranges, setRanges] = useState<Range[]>([]);
  const [index, setIndex] = useState(0);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setRanges([]);
    setIndex(0);
  }, []);

  useEffect(() => {
    if (!active) close();
  }, [active, close]);

  useEffect(() => {
    if (!active || !isInteractive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || hasActiveOverlay() || isImeComposingKeyboardEvent(event))
        return;
      if (isFindShortcut(event, findShortcutPlatform())) {
        event.preventDefault();
        setOpen(true);
        widget.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [active, isInteractive]);

  useEffect(() => {
    if (!open || !root.current) {
      setRanges([]);
      return;
    }
    const next = collectRanges(root.current, query);
    setRanges(next);
    setIndex(0);
  }, [open, query]);

  useEffect(() => {
    CSS.highlights.delete(name);
    CSS.highlights.delete(`${name}-current`);
    if (!open || ranges.length === 0) return;
    CSS.highlights.set(name, new Highlight(...ranges));
    const selected = ranges[Math.min(index, ranges.length - 1)];
    CSS.highlights.set(`${name}-current`, new Highlight(selected));
    selected.startContainer.parentElement?.scrollIntoView({ block: "center" });
    return () => {
      CSS.highlights.delete(name);
      CSS.highlights.delete(`${name}-current`);
    };
  }, [open, ranges, index, name]);

  const next = useCallback(
    () => setIndex((value) => (ranges.length ? (value + 1) % ranges.length : 0)),
    [ranges.length],
  );
  const previous = useCallback(
    () => setIndex((value) => (ranges.length ? (value - 1 + ranges.length) % ranges.length : 0)),
    [ranges.length],
  );

  const limited = ranges.length >= MAX_MATCHES ? "+" : "";
  let status = "";
  if (query.trim()) {
    status = ranges.length
      ? t("paneFind.position", { current: index + 1, total: `${ranges.length}${limited}` })
      : t("paneFind.noMatches");
  }

  return (
    <div ref={root} style={ROOT_STYLE}>
      <style>{`::highlight(${name}) { background-color: ${styles.match.backgroundColor}; color: ${styles.match.color}; } ::highlight(${name}-current) { background-color: ${styles.current.backgroundColor}; color: ${styles.current.color}; }`}</style>
      {children}
      {open ? (
        <View style={styles.overlay} dataSet={WIDGET_DATASET}>
          <PaneFind
            ref={widget}
            query={query}
            status={status}
            canNavigate={ranges.length > 0}
            onQueryChange={setQuery}
            onNext={next}
            onPrevious={previous}
            onClose={close}
          />
        </View>
      ) : null}
    </div>
  );
}

const ROOT_STYLE = {
  display: "flex",
  flexDirection: "column",
  flex: 1,
  minHeight: 0,
  position: "relative",
} as const;

const styles = StyleSheet.create((theme) => ({
  overlay: {
    position: "absolute",
    top: theme.spacing[2],
    right: theme.spacing[3],
    zIndex: 10,
    maxWidth: "100%",
  },
  match: { backgroundColor: theme.colors.surface3, color: theme.colors.foreground },
  current: { backgroundColor: theme.colors.statusWarning, color: theme.colors.surface0 },
}));
