// Some providers emit text parts that hold only zero-width or other format
// characters. `String.trim()` keeps them, so such a part still becomes an
// assistant row that renders an empty paragraph. Treat it as invisible.
const INVISIBLE_TEXT_PATTERN = /[\p{Cf}\p{Cc}\s]/gu;

export function hasVisibleText(text: string): boolean {
  return text.replace(INVISIBLE_TEXT_PATTERN, "").length > 0;
}
