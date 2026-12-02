import { Parser } from "htmlparser2";

// MathJax's fontCache:none output needs geometry only. Rebuilding an allowlist
// also excludes CSS URLs, filters, images, links, animation and foreign content.
const ELEMENTS = new Set([
  "svg",
  "g",
  "path",
  "rect",
  "line",
  "circle",
  "ellipse",
  "polygon",
  "polyline",
  "text",
]);
const NUMERIC = new Set([
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "width",
  "height",
  "rx",
  "ry",
  "r",
  "cx",
  "cy",
  "stroke-width",
  "font-size",
]);
const NUMBERS = /^[\d.eE+\-,\s]+$/;
const escapeAttribute = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

function isSafeAttribute(key: string, value: string): boolean {
  if (NUMERIC.has(key)) return /^[\d.eE+-]+(?:ex|em|px|%)?$/.test(value);
  switch (key) {
    case "viewBox":
    case "points":
      return NUMBERS.test(value);
    case "d":
      return /^[MmZzLlHhVvCcSsQqTtAa\d.eE+\-,\s]+$/.test(value);
    case "fill":
    case "stroke":
      return value === "currentColor" || value === "none";
    case "transform":
      return /^(?:(?:translate|scale|matrix|rotate)\([\d.eE+\-,\s]+\)\s*)+$/.test(value);
    case "overflow":
      return value === "visible";
    case "preserveAspectRatio":
      return /^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?: (?:meet|slice))?)$/.test(value);
    case "xmlns":
      return value === "http://www.w3.org/2000/svg";
    default:
      return false;
  }
}

export function sanitizeMathSvgString(svg: string): string {
  if (svg.length > 512 * 1024) return "";
  const output: string[] = [];
  const stack: boolean[] = [];
  const names: string[] = [];
  const parser = new Parser(
    {
      onopentag(name, attributes) {
        const allowed =
          ELEMENTS.has(name) && (stack.length === 0 ? name === "svg" : stack.at(-1) === true);
        stack.push(allowed);
        names.push(name);
        if (!allowed) return;
        const safe: string[] = [];
        for (const [key, value] of Object.entries(attributes)) {
          if (isSafeAttribute(key, value)) safe.push(`${key}="${escapeAttribute(value)}"`);
        }
        output.push(`<${name}${safe.length ? ` ${safe.join(" ")}` : ""}>`);
      },
      ontext(text) {
        if (stack.at(-1) && names.at(-1) === "text") output.push(escapeAttribute(text));
      },
      onclosetag(name) {
        names.pop();
        if (stack.pop()) output.push(`</${name}>`);
      },
    },
    { xmlMode: true, decodeEntities: true },
  );
  parser.end(svg);
  return output.join("");
}
