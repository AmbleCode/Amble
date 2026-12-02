import { useRef } from "react";
import type { createCompactMarkdownStyles, createMarkdownStyles } from "@/styles/markdown-styles";
type MarkdownStyle = ReturnType<typeof createMarkdownStyles | typeof createCompactMarkdownStyles>;
function equalRules(left: object, right: object): boolean {
  const entries = Object.entries(left);
  return (
    entries.length === Object.keys(right).length &&
    entries.every(
      ([key, value]) => Object.hasOwn(right, key) && Object.is(value, Reflect.get(right, key)),
    )
  );
}
function equalStyles(left: MarkdownStyle, right: MarkdownStyle): boolean {
  const entries = Object.entries(left);
  return (
    entries.length === Object.keys(right).length &&
    entries.every(([key, value]) => {
      const next: unknown = Reflect.get(right, key);
      return (
        Object.hasOwn(right, key) &&
        typeof next === "object" &&
        next !== null &&
        equalRules(value, next)
      );
    })
  );
}
// withUnistyles preserves theme subscriptions but deep-clones mapped styles on
// each text render. Reuse identical scalar rules to avoid renderer recreation and
// atomic CSS compilation. Changed non-scalar identities always invalidate too.
export function useStableMarkdownStyles(styles: MarkdownStyle): MarkdownStyle {
  const previous = useRef(styles);
  if (previous.current !== styles && !equalStyles(previous.current, styles))
    previous.current = styles;
  return previous.current;
}
