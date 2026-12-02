// Shared contracts for the visual-controls feature. This module stays free of
// React, React Native and Unistyles so the change-set computation can run in a
// plain unit test and in the inert native transport.

// ---------------------------------------------------------------------------
// Targets
// ---------------------------------------------------------------------------

/**
 * What the controls act on. `element` is the shape an element inspector (WS1)
 * can produce from its descriptor; `surface` is the fallback when no element is
 * selected, and acts on the whole preview surface.
 */
export type VisualTarget = ElementTarget | SurfaceTarget;

export interface ElementTarget {
  kind: "element";
  selector: string;
  label?: string;
  /** Optional inspector path (for example `main > div:nth-child(2)`), review only. */
  path?: string;
}

export interface SurfaceTarget {
  kind: "surface";
  id: string;
  label: string;
}

export function surfaceTarget(id: string, label: string): SurfaceTarget {
  return { kind: "surface", id, label };
}

export function elementTarget(selector: string, label?: string, path?: string): ElementTarget {
  return { kind: "element", selector, label, path };
}

/** CSS selector the change set is written against. */
export function targetSelector(target: VisualTarget): string {
  if (target.kind === "element") return target.selector;
  return `[data-visual-surface="${target.id}"]`;
}

/** Human label for review output. */
export function describeTarget(target: VisualTarget): string {
  if (target.kind === "element") return target.label ?? target.selector;
  return target.label;
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

export type VisualControlId =
  | "padding"
  | "fontSize"
  | "fontWeight"
  | "textAlign"
  | "textColor"
  | "backgroundColor";

export type VisualProperty =
  | "padding"
  | "font-size"
  | "font-weight"
  | "text-align"
  | "color"
  | "background-color";

/** A bounded pick: `id` is always one of the control's declared options. */
export interface VisualControlOption {
  id: string;
  label: string;
}

export type VisualTokenGroup = "spacing" | "fontSize" | "fontWeight" | "colors";

export interface VisualControlDefinition {
  id: VisualControlId;
  label: string;
  hint: string;
  property: VisualProperty;
  tokenGroup: VisualTokenGroup | null;
  options: readonly VisualControlOption[];
}

/** Selected option id per control. An absent control emits no declaration. */
export type VisualControlState = Partial<Record<VisualControlId, string>>;

/** Resolved design-token values the change set is computed from. */
export interface VisualTokenSource {
  spacing: Readonly<Record<string, number>>;
  fontSize: Readonly<Record<string, number>>;
  fontWeight: Readonly<Record<string, string>>;
  colors: Readonly<Record<string, string>>;
}

// ---------------------------------------------------------------------------
// Change set
// ---------------------------------------------------------------------------

export interface VisualDeclaration {
  controlId: VisualControlId;
  label: string;
  property: VisualProperty;
  /** The bounded option id that was chosen. */
  token: string;
  /** The resolved CSS value; always a string so serialization is deterministic. */
  value: string;
}

export interface VisualChangeSet {
  target: VisualTarget;
  selector: string;
  declarations: VisualDeclaration[];
  isEmpty: boolean;
  /** A single CSS rule, or an empty string when nothing changed. */
  cssText: string;
  /** Unified diff of the rule, or an empty string when nothing changed. */
  diff: string;
  /** React Native style object equivalent, for a live surface preview. */
  rnStyle: Record<string, string | number>;
}

export interface VisualChangeSetApplyRequest {
  changeSet: VisualChangeSet;
  /** The user has explicitly confirmed the reviewed change set. */
  confirmed: boolean;
}

export type ChangeSetApplyReason = "ok" | "empty" | "unconfirmed";

export interface VisualChangeSetApplyDecision {
  allowed: boolean;
  reason: ChangeSetApplyReason;
}

// ---------------------------------------------------------------------------
// Live preview transport
// ---------------------------------------------------------------------------

export interface PreviewStyleTransport {
  /** False when the platform cannot apply a live preview. */
  readonly available: boolean;
  /** Why live preview is unavailable; null when it is available. */
  readonly reason: string | null;
  apply(target: VisualTarget, declarations: readonly VisualDeclaration[]): void;
  clear(target?: VisualTarget): void;
}
