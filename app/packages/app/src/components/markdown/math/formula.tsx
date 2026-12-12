// Adapted by Amble from derrickzhde/paseo d673dbcbb80692151645a86a0d98b549f784eef0 (Apache-2.0).
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SvgXml } from "react-native-svg";
import { getLoadedMathEngine, loadMathEngine, type MathEngine } from "@/utils/math-svg";
import { computeMathLayout } from "./layout";
import type { MathSourceFormula } from "./source";

export interface MathFormulaProps extends MathSourceFormula {
  /** On its own lines rather than inside one. */
  block: boolean;
}

/**
 * A typeset formula, or its source until the engine arrives and whenever it cannot typeset it.
 * Sizes are in `em` and the colour is inherited, so a formula follows the text around it.
 * Web and Electron only.
 */
export function MathFormula({ tex, display, source, block }: MathFormulaProps) {
  const [engine, setEngine] = useState<MathEngine | null>(getLoadedMathEngine);
  const rendered = useMemo(() => engine?.render(tex, display) ?? null, [engine, tex, display]);

  useEffect(() => {
    if (engine) return;
    let cancelled = false;
    void loadMathEngine()
      .then((loaded) => {
        if (!cancelled) setEngine(loaded);
        return null;
      })
      .catch(() => {
        /* Source remains readable when the optional chunk fails. */
      });
    return () => {
      cancelled = true;
    };
  }, [engine]);

  if (!rendered) return <MathSourceText source={source} />;
  const layout = computeMathLayout(rendered, 1);
  const image = (
    <SvgXml xml={rendered.svg} width={`${layout.width}em`} height={`${layout.height}em`} />
  );
  if (block) {
    return (
      <div
        style={BLOCK_STYLE}
        tabIndex={0}
        role="math"
        aria-label={source}
        data-paseo-markdown-math-source={source}
      >
        {image}
      </div>
    );
  }
  return (
    <InlineMathFrame source={source} depth={layout.depth}>
      {image}
    </InlineMathFrame>
  );
}

function MathSourceText({ source }: { source: string }) {
  return (
    <span
      style={SOURCE_STYLE}
      data-paseo-markdown-math-source={source}
      data-paseo-markdown-math-source-text="true"
    >
      {source}
    </span>
  );
}

function contentWidth(element: HTMLElement) {
  const style = getComputedStyle(element);
  return (
    element.clientWidth -
    (parseFloat(style.paddingLeft) || 0) -
    (parseFloat(style.paddingRight) || 0)
  );
}

function mathFrameOwner(frame: HTMLElement): HTMLElement | null {
  const paragraph = frame.closest<HTMLElement>("p");
  if (paragraph) return paragraph;
  // Other Markdown owners (for example headings/cells) can omit a paragraph.
  // Use the narrowest actual ancestor content box, including pane/list insets.
  let owner = frame.parentElement;
  let ancestor = owner;
  let width = Infinity;
  while (ancestor) {
    const nextWidth = contentWidth(ancestor);
    if (nextWidth > 0 && nextWidth < width) {
      owner = ancestor;
      width = nextWidth;
    }
    ancestor = ancestor.parentElement;
  }
  return owner;
}

/** Bounds a wide formula to its line, scrolling it, without shrinking it. */
function InlineMathFrame({
  source,
  depth,
  children,
}: {
  source: string;
  depth: number;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [availableWidth, setAvailableWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const owner = ref.current ? mathFrameOwner(ref.current) : null;
    if (!owner) return;
    const measure = () => {
      const width = contentWidth(owner);
      setAvailableWidth(width > 0 ? width : null);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(owner);
    return () => observer.disconnect();
  }, []);
  const style = useMemo(
    () => ({
      display: "inline-block" as const,
      maxWidth: availableWidth ?? "100%",
      overflowX: "auto" as const,
      lineHeight: 0,
      verticalAlign: `${-depth}em`,
    }),
    [availableWidth, depth],
  );
  return (
    <span
      ref={ref}
      style={style}
      tabIndex={0}
      role="math"
      aria-label={source}
      data-paseo-markdown-math-source={source}
    >
      {children}
    </span>
  );
}

const SOURCE_STYLE = { overflowWrap: "anywhere", whiteSpace: "pre-wrap" } as const;
// Centred while it fits; a wider formula starts at the left and scrolls.
const BLOCK_STYLE = {
  maxWidth: "100%",
  overflowX: "auto",
  textAlign: "center",
  lineHeight: 0,
} as const;
