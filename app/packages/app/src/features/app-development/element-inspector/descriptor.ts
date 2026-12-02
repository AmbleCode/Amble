export interface ElementBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ElementReactSource {
  fileName: string | null;
  lineNumber: number | null;
  columnNumber: number | null;
  componentName: string | null;
}

/** Raw payload a cooperating guest transport returns for a picked element. */
export interface ElementSelection {
  url: string;
  selector: string;
  tag: string;
  text: string;
  outerHTML: string;
  computedStyles: Record<string, string>;
  boundingRect: ElementBoundingBox;
  reactSource: ElementReactSource | null;
  parentChain: string[];
  children: string[];
  attributes?: Record<string, string>;
}

/**
 * Transport-neutral description of a picked element. Kept small and stable so a
 * targeted edit can name one element across surfaces and sessions.
 */
export interface ElementDescriptor {
  tag: string;
  id: string | null;
  classes: string[];
  path: string[];
  selector: string;
  boundingBox: ElementBoundingBox;
  text: string;
}

export const ELEMENT_DESCRIPTOR_TEXT_LIMIT = 200;

export function buildElementDescriptor(selection: ElementSelection): ElementDescriptor {
  return {
    tag: selection.tag,
    id: elementId(selection),
    classes: elementClasses(selection),
    path: elementPath(selection.selector),
    selector: selection.selector,
    boundingBox: normalizeBoundingBox(selection.boundingRect),
    text: selection.text.trim().slice(0, ELEMENT_DESCRIPTOR_TEXT_LIMIT),
  };
}

function elementId(selection: ElementSelection): string | null {
  const attribute = selection.attributes?.id?.trim();
  if (attribute) return attribute;
  const match = /^#([^ >.:#]+)/.exec(selection.selector);
  return match?.[1] ?? null;
}

function elementClasses(selection: ElementSelection): string[] {
  return (selection.attributes?.class ?? "")
    .split(/\s+/)
    .map((value) => value.trim())
    .filter(Boolean);
}

/** Splits a CSS selector into the ancestor path segments the guest reported. */
export function elementPath(selector: string): string[] {
  return selector
    .split(">")
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function normalizeBoundingBox(box: ElementBoundingBox): ElementBoundingBox {
  return {
    x: Math.round(box.x),
    y: Math.round(box.y),
    width: Math.round(box.width),
    height: Math.round(box.height),
  };
}

function identity(descriptor: ElementDescriptor): string {
  const id = descriptor.id ? `#${descriptor.id}` : "";
  const classes = descriptor.classes.map((name) => `.${name}`).join("");
  return `${descriptor.tag}${id}${classes}`;
}

/** The copyable selector for a descriptor, falling back to its ancestor path. */
export function formatElementSelector(descriptor: ElementDescriptor): string {
  const selector = descriptor.selector.trim();
  return selector || descriptor.path.join(" > ") || descriptor.tag;
}

/** A compact, copyable description of the picked element. */
export function formatElementDescriptor(descriptor: ElementDescriptor): string {
  const { x, y, width, height } = descriptor.boundingBox;
  const lines = [
    identity(descriptor),
    `selector: ${formatElementSelector(descriptor)}`,
    `path: ${descriptor.path.join(" > ") || descriptor.tag}`,
    `box: ${width}\u00d7${height} at (${x},${y})`,
  ];
  if (descriptor.text) lines.push(`text: ${JSON.stringify(descriptor.text)}`);
  return lines.join("\n");
}

/** One-line label for the element under the pointer. */
export function describeElementDescriptor(descriptor: ElementDescriptor): string {
  const text = descriptor.text.replace(/\s+/g, " ").trim();
  return text ? `${identity(descriptor)} \u00b7 ${text}` : identity(descriptor);
}
