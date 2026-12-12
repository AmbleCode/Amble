// Adapted by Amble from derrickzhde/paseo d673dbcbb80692151645a86a0d98b549f784eef0 (Apache-2.0).
import { sanitizeMathSvgString } from "./math-svg-sanitize";
export { sanitizeMathSvgString } from "./math-svg-sanitize";

export interface MathSvg {
  svg: string;
  widthEx: number;
  heightEx: number;
  depthEx: number;
}

export interface MathEngine {
  render(tex: string, display: boolean): MathSvg | null;
}

const MAX_TEX_LENGTH = 4096;
const CACHE_LIMIT = 64;
const CACHE_BYTES_LIMIT = 4 * 1024 * 1024;
// Volume cap is a secondary gate; the primary gate is MAX_TEX_LENGTH (4096 chars).
// Real formulas top out around a 10×10 pmatrix at ~178 KiB; 512 KiB is ~3× that headroom.
// Degenerate inputs (515-term sum, 4096 repeated letters) start at ~1259 KiB.
const MAX_SVG_BYTES = 512 * 1024;

function isMathInputAllowed(tex: string): boolean {
  if (!tex.trim() || tex.length > MAX_TEX_LENGTH) return false;
  // Definitions and preamble repetition can amplify input before output limits.
  if (
    /\\(?:def|gdef|edef|xdef|let|futurelet|newcommand|renewcommand|providecommand|csname|expandafter|require|autoload)\b/.test(
      tex,
    ) ||
    /\*\s*\{/.test(tex)
  )
    return false;
  let nesting = 0;
  for (let index = 0; index < tex.length; index++) {
    if (tex[index] === "\\") {
      index++;
      continue;
    }
    if (tex[index] === "{" && ++nesting > 32) return false;
    if (tex[index] === "}") nesting--;
  }
  return true;
}

function mathFromMarkup(html: string): MathSvg | null {
  if (html.includes("merror") || html.includes("data-mjx-error")) return null;
  const raw = extractTopLevelSvg(html);
  if (!raw || raw.length > MAX_SVG_BYTES) return null;
  const dimensions = parseSvgDimensions(raw);
  if (
    !dimensions ||
    dimensions.widthEx <= 0 ||
    dimensions.heightEx <= 0 ||
    dimensions.widthEx > 4096 ||
    dimensions.heightEx > 512 ||
    dimensions.depthEx > 512
  )
    return null;
  const svg = sanitizeMathSvgString(raw);
  return svg ? { svg, ...dimensions } : null;
}

let enginePromise: Promise<MathEngine> | null = null;
let loadedEngine: MathEngine | null = null;

export function loadMathEngine(): Promise<MathEngine> {
  if (!enginePromise) {
    enginePromise = createMathEngine()
      .then((engine) => {
        loadedEngine = engine;
        return engine;
      })
      .catch((error: unknown) => {
        enginePromise = null;
        throw error;
      });
  }
  return enginePromise;
}

// Loading is deferred until a formula mounts; ordinary Markdown loads no engine.
export function getLoadedMathEngine(): MathEngine | null {
  return loadedEngine;
}

async function createMathEngine(): Promise<MathEngine> {
  const [
    mathjaxModule,
    texModule,
    _amsConfigurationModule,
    svgModule,
    liteAdaptorModule,
    htmlHandlerModule,
  ] = await Promise.all([
    import("mathjax-full/js/mathjax.js"),
    import("mathjax-full/js/input/tex.js"),
    import("mathjax-full/js/input/tex/ams/AmsConfiguration.js"),
    import("mathjax-full/js/output/svg.js"),
    import("mathjax-full/js/adaptors/liteAdaptor.js"),
    import("mathjax-full/js/handlers/html.js"),
  ]);
  void _amsConfigurationModule;
  const { mathjax } = mathjaxModule;
  const { TeX } = texModule;
  const { SVG } = svgModule;
  const { liteAdaptor } = liteAdaptorModule;
  const { RegisterHTMLHandler } = htmlHandlerModule;

  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);

  const createTexJax = () =>
    new TeX({
      packages: ["base", "ams"],
      // Typical formulas expand a handful of macros; 1000 blocks nested \newcommand bombs
      // while leaving room for AMS constructs like matrices and operator names.
      maxMacros: 1000,
      // MathJax default is 5120 bytes; 8192 fits the 4096-char input cap plus delimiter
      // and grouping overhead without allowing unbounded parse-buffer growth.
      maxBuffer: 8192,
    });
  const svgJax = new SVG({ fontCache: "none" });

  const cache = new Map<string, MathSvg>();
  const cacheOrder: string[] = [];
  let cacheBytes = 0;

  return {
    render(tex: string, display: boolean): MathSvg | null {
      if (!isMathInputAllowed(tex)) return null;

      const cacheKey = `${display ? "d" : "i"}:${tex}`;
      const cached = cache.get(cacheKey);
      if (cached) {
        return cached;
      }

      // A fresh input jax keeps parse state local to each formula, independent
      // of message order and cache eviction.
      const document = mathjax.document("", { InputJax: createTexJax(), OutputJax: svgJax });
      let node: ReturnType<typeof document.convert>;
      try {
        node = document.convert(tex, { display });
      } catch {
        return null;
      }

      const result = mathFromMarkup(adaptor.innerHTML(node));
      if (!result) return null;

      while (cache.size >= CACHE_LIMIT || cacheBytes + result.svg.length > CACHE_BYTES_LIMIT) {
        const oldestKey = cacheOrder.shift();
        if (oldestKey !== undefined) {
          cacheBytes -= cache.get(oldestKey)?.svg.length ?? 0;
          cache.delete(oldestKey);
        }
      }
      cache.set(cacheKey, result);
      cacheBytes += result.svg.length;
      cacheOrder.push(cacheKey);

      return result;
    },
  };
}

interface SvgDimensions {
  widthEx: number;
  heightEx: number;
  depthEx: number;
}

// MathJax puts exactly one top-level <svg> in the adaptor container; nested <svg>
// elements are stretchy delimiter paths inside it. Slice from first open to last close.
function extractTopLevelSvg(html: string): string | null {
  const start = html.indexOf("<svg");
  if (start === -1) {
    return null;
  }
  const end = html.lastIndexOf("</svg>");
  if (end === -1 || end < start) {
    return null;
  }
  return html.slice(start, end + "</svg>".length);
}

function parseSvgDimensions(svg: string): SvgDimensions | null {
  const openTagMatch = svg.match(/^<svg\b[^>]*>/i);
  if (!openTagMatch) {
    return null;
  }
  const openTag = openTagMatch[0];

  const widthEx = parseExAttribute(openTag, "width");
  const heightEx = parseExAttribute(openTag, "height");
  const depthEx = parseVerticalAlignDepth(openTag);

  if (widthEx === null || heightEx === null || depthEx === null) {
    return null;
  }

  return { widthEx, heightEx, depthEx };
}

function parseExAttribute(tag: string, attributeName: string): number | null {
  const match = tag.match(new RegExp(String.raw`\b${attributeName}\s*=\s*"([\d.]+)ex"`, "i"));
  if (!match) {
    return null;
  }
  const value = Number.parseFloat(match[1]);
  return Number.isFinite(value) ? value : null;
}

function parseVerticalAlignDepth(tag: string): number | null {
  const styleMatch = tag.match(/\bstyle\s*=\s*"([^"]*)"/i);
  if (!styleMatch) {
    return null;
  }
  const verticalAlignMatch = styleMatch[1].match(/vertical-align\s*:\s*(-?[\d.]+)ex/i);
  if (!verticalAlignMatch) {
    return null;
  }
  const value = Number.parseFloat(verticalAlignMatch[1]);
  return Number.isFinite(value) ? Math.abs(value) : null;
}
