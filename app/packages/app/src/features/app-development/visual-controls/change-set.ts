import {
  resolveControlValue,
  toReactNativeValue,
  VISUAL_CONTROL_RN_STYLE_KEY,
  VISUAL_CONTROLS,
} from "./controls";
import { unifiedDiff } from "./unified-diff";
import {
  describeTarget,
  targetSelector,
  type VisualChangeSet,
  type VisualChangeSetApplyDecision,
  type VisualChangeSetApplyRequest,
  type VisualControlState,
  type VisualDeclaration,
  type VisualTarget,
  type VisualTokenSource,
} from "./types";

export interface BuildChangeSetOptions {
  /**
   * The existing CSS block this change set replaces, when one is known. An
   * empty string (the default) diffs against nothing, so the diff is a pure
   * addition.
   */
  originalCss?: string;
  /** Path shown in the diff headers. */
  path?: string;
}

const DEFAULT_DIFF_PATH = "visual-controls.css";

function renderCss(selector: string, declarations: readonly VisualDeclaration[]): string {
  if (declarations.length === 0) return "";
  const body = declarations.map((entry) => `  ${entry.property}: ${entry.value};`).join("\n");
  return `${selector} {\n${body}\n}\n`;
}

function buildRnStyle(declarations: readonly VisualDeclaration[]): Record<string, string | number> {
  const style: Record<string, string | number> = {};
  for (const entry of declarations) {
    style[VISUAL_CONTROL_RN_STYLE_KEY[entry.controlId]] = toReactNativeValue(
      entry.controlId,
      entry.value,
    );
  }
  return style;
}

/**
 * Turn the selected bounded options into a reviewable change set. Nothing here
 * touches the project: it computes values and a diff, and the caller decides
 * whether to export or apply them.
 */
export function buildChangeSet(
  target: VisualTarget,
  state: VisualControlState,
  tokens: VisualTokenSource,
  options: BuildChangeSetOptions = {},
): VisualChangeSet {
  const declarations: VisualDeclaration[] = [];
  for (const control of VISUAL_CONTROLS) {
    const optionId = state[control.id];
    if (!optionId) continue;
    const value = resolveControlValue(control, optionId, tokens);
    if (value === null) continue;
    declarations.push({
      controlId: control.id,
      label: control.label,
      property: control.property,
      token: optionId,
      value,
    });
  }

  const selector = targetSelector(target);
  const cssText = renderCss(selector, declarations);
  const beforeText = options.originalCss ?? "";
  const diff = unifiedDiff(beforeText, cssText, options.path ?? DEFAULT_DIFF_PATH);

  return {
    target,
    selector,
    declarations,
    isEmpty: diff.length === 0,
    cssText,
    diff,
    rnStyle: buildRnStyle(declarations),
  };
}

/** One line per declaration, for an inline review list. */
export function summarizeChangeSet(changeSet: VisualChangeSet): string[] {
  return changeSet.declarations.map(
    (entry) => `${entry.property}: ${entry.value} · ${entry.label}`,
  );
}

export function describeChangeSetTarget(changeSet: VisualChangeSet): string {
  return describeTarget(changeSet.target);
}

/**
 * The single gate between a reviewed change set and writing anything. A caller
 * must not mutate a project when this returns `allowed: false`.
 */
export function evaluateChangeSetApply(
  request: VisualChangeSetApplyRequest,
): VisualChangeSetApplyDecision {
  if (request.changeSet.isEmpty) return { allowed: false, reason: "empty" };
  if (!request.confirmed) return { allowed: false, reason: "unconfirmed" };
  return { allowed: true, reason: "ok" };
}
