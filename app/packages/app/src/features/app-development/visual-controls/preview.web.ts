import { createInertPreviewTransport } from "./preview-inert";
import type { PreviewStyleTransport, VisualDeclaration, VisualTarget } from "./types";

export { createInertPreviewTransport } from "./preview-inert";

// Minimal structural DOM types so this module does not depend on the DOM lib
// being present in every compile target.
interface DomStyle {
  setProperty(name: string, value: string): void;
  getPropertyValue(name: string): string;
  removeProperty(name: string): void;
}

interface DomElementLike {
  style: DomStyle;
}

interface DomQueryRoot {
  querySelector(selector: string): DomElementLike | null;
}

const UNAVAILABLE_REASON =
  "Live preview is unavailable in this browser session, so the change set is export-only.";

function resolveDocument(): DomQueryRoot | null {
  const candidate = (globalThis as { document?: DomQueryRoot }).document;
  return candidate ?? null;
}

function selectorFor(target: VisualTarget): string {
  if (target.kind === "element") return target.selector;
  return `[data-visual-surface="${target.id}"]`;
}

/**
 * Apply a reviewed change set to the live preview surface by writing inline CSS
 * properties. It only touches the preview DOM, never project files. Every
 * property it writes is restored on `clear`, and a property whose control the
 * user clears is reverted on the next `apply`.
 */
export function createPreviewTransport(root?: DomQueryRoot): PreviewStyleTransport {
  const documentRoot = root ?? resolveDocument();
  if (!documentRoot) return createInertPreviewTransport(UNAVAILABLE_REASON);
  const queryRoot: DomQueryRoot = documentRoot;

  // Original inline value per element/property, and the properties this
  // transport currently owns. Kept together so a revert is exact.
  const snapshots = new Map<DomElementLike, Map<string, string>>();
  const applied = new Map<DomElementLike, Set<string>>();

  function restoreProperty(element: DomElementLike, property: string): void {
    const previous = snapshots.get(element)?.get(property);
    if (previous === undefined || previous.length === 0) element.style.removeProperty(property);
    else element.style.setProperty(property, previous);
  }

  function restore(element: DomElementLike): void {
    const owned = applied.get(element);
    if (owned) {
      for (const property of owned) restoreProperty(element, property);
    }
    snapshots.delete(element);
    applied.delete(element);
  }

  function resolveElement(target: VisualTarget): DomElementLike | null {
    try {
      return queryRoot.querySelector(selectorFor(target));
    } catch {
      return null;
    }
  }

  const apply = (target: VisualTarget, declarations: readonly VisualDeclaration[]): void => {
    const element = resolveElement(target);
    if (!element) return;

    let snapshot = snapshots.get(element);
    if (!snapshot) {
      snapshot = new Map<string, string>();
      snapshots.set(element, snapshot);
    }
    let owned = applied.get(element);
    if (!owned) {
      owned = new Set<string>();
      applied.set(element, owned);
    }

    const desired = new Set<string>(declarations.map((declaration) => declaration.property));
    for (const property of Array.from(owned)) {
      if (!desired.has(property)) {
        restoreProperty(element, property);
        owned.delete(property);
      }
    }

    for (const declaration of declarations) {
      if (!snapshot.has(declaration.property)) {
        snapshot.set(declaration.property, element.style.getPropertyValue(declaration.property));
      }
      element.style.setProperty(declaration.property, declaration.value);
      owned.add(declaration.property);
    }
  };

  const clear = (target?: VisualTarget): void => {
    if (target) {
      const element = resolveElement(target);
      if (element) restore(element);
      return;
    }
    for (const element of Array.from(applied.keys())) restore(element);
  };

  return { available: true, reason: null, apply, clear };
}
