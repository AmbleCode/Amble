import { OfficeReadError } from "../model";

export interface RtfFormatting {
  font: number;
  size: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  color: number;
  background: number;
  align: "left" | "right" | "center" | "justify";
  before: number;
  after: number;
  left: number;
  right: number;
  first: number;
}
export const defaultRtfFormatting = (font = 0): RtfFormatting => ({
  font,
  size: 24,
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  color: 0,
  background: 0,
  align: "left",
  before: 0,
  after: 0,
  left: 0,
  right: 0,
  first: 0,
});
export const escapeRtfHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!,
  );
export function rtfNumber(value: number | undefined, fallback: number, maximum = 240000) {
  const result = value ?? fallback;
  if (!Number.isSafeInteger(result) || Math.abs(result) > maximum)
    throw new OfficeReadError("OFFICE_LIMIT");
  return result;
}
export function rtfCharacterCss(
  format: RtfFormatting,
  fonts: Map<number, string>,
  colors: string[],
) {
  const font = (fonts.get(format.font) ?? "Times New Roman")
    .slice(0, 128)
    .replace(/[\\'";<>]/g, "");
  const lines = [`font-family:'${font}'`, `font-size:${format.size / 2}pt`];
  if (format.bold) lines.push("font-weight:bold");
  if (format.italic) lines.push("font-style:italic");
  if (format.underline || format.strike)
    lines.push(
      `text-decoration:${format.underline ? "underline " : ""}${format.strike ? "line-through" : ""}`,
    );
  if (colors[format.color]) lines.push(`color:${colors[format.color]}`);
  if (format.background > 0 && colors[format.background])
    lines.push(`background:${colors[format.background]}`);
  return lines.join(";");
}
export function rtfParagraphCss(format: RtfFormatting) {
  return `white-space:pre-wrap;text-align:${format.align};margin-top:${format.before / 15}px;margin-bottom:${format.after / 15}px;padding-left:${format.left / 15}px;padding-right:${format.right / 15}px;text-indent:${format.first / 15}px`;
}
export function applyRtfFormatting(
  word: string,
  value: number | undefined,
  format: RtfFormatting,
): boolean {
  const toggles: Record<string, "bold" | "italic" | "underline" | "strike"> = {
    b: "bold",
    i: "italic",
    ul: "underline",
    strike: "strike",
  };
  if (toggles[word]) {
    format[toggles[word]] = value !== 0;
    return true;
  }
  if (word === "ulnone") {
    format.underline = false;
    return true;
  }
  const numbers: Record<
    string,
    "font" | "size" | "color" | "background" | "before" | "after" | "left" | "right" | "first"
  > = {
    f: "font",
    fs: "size",
    cf: "color",
    highlight: "background",
    sb: "before",
    sa: "after",
    li: "left",
    ri: "right",
    fi: "first",
  };
  if (numbers[word]) {
    const key = numbers[word];
    let maximum = 240000;
    if (key === "size") maximum = 1200;
    else if (["font", "color", "background"].includes(key)) maximum = 1024;
    const amount = rtfNumber(value, 0, maximum);
    if (
      (key === "size" && amount <= 0) ||
      (["font", "color", "background"].includes(key) && amount < 0)
    )
      throw new OfficeReadError("OFFICE_INVALID");
    format[key] = amount;
    return true;
  }
  const alignments: Record<string, RtfFormatting["align"]> = {
    ql: "left",
    qr: "right",
    qc: "center",
    qj: "justify",
  };
  if (alignments[word]) {
    format.align = alignments[word];
    return true;
  }
  return false;
}
