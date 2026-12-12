import { createContext } from "react";
import type { MathSourceFormula } from "./source";

export { MathFormula } from "./formula";
export {
  MATH_FENCE_LANGUAGE,
  MATH_LINK_SCHEME,
  replaceMarkdownMath,
  type MathSourceFormula,
} from "./source";

export interface MarkdownMath {
  formulas: readonly MathSourceFormula[];
  /** The text size and tone around a formula on its own lines. */
  compact: boolean;
  muted: boolean;
}

export const MarkdownMathContext = createContext<MarkdownMath>({
  formulas: [],
  compact: false,
  muted: false,
});
