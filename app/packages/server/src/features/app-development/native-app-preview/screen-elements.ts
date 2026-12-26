/**
 * What is on a preview's screen, as the platform's accessibility tree reports it, so an agent can
 * name an element instead of guessing coordinates from a screenshot.
 *
 * The idea (read the accessibility tree, address elements by reference) follows
 * callstack/agent-device and mobile-next/mobile-mcp. No code is copied.
 */

export const MAX_SCREEN_ELEMENTS = 250;
const MAX_TEXT = 200;

export interface NativeScreenElement {
  /** Position in this list; only valid for the snapshot that returned it. */
  ref: number;
  /** Platform role, for example Button or android.widget.EditText. */
  role: string;
  label?: string;
  id?: string;
  value?: string;
  /** Center in pixels of the preview's screenshot; tap here. */
  x: number;
  y: number;
  width: number;
  height: number;
  enabled: boolean;
  focused?: boolean;
  /** True when the element takes taps or typing. */
  interactive: boolean;
}

export interface NativeScreenSnapshot {
  /** Pixels of the screenshot the coordinates belong to. */
  width: number;
  height: number;
  elements: NativeScreenElement[];
  /** True when more elements existed than the list holds. */
  truncated: boolean;
}

export function clip(value: string | undefined): string | undefined {
  if (!value) return undefined;
  // Strip control characters so app text cannot reshape the tool result.
  const clean = Array.from(value, (char) => {
    const code = char.charCodeAt(0);
    return code < 32 || code === 127 ? " " : char;
  })
    .join("")
    .trim();
  if (!clean) return undefined;
  return clean.length > MAX_TEXT ? `${clean.slice(0, MAX_TEXT)}…` : clean;
}

function unescapeXml(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot|apos);/giu, (_, entity: string) => {
    switch (entity.toLowerCase()) {
      case "amp":
        return "&";
      case "lt":
        return "<";
      case "gt":
        return ">";
      case "quot":
        return '"';
      case "apos":
        return "'";
      default: {
        const code =
          entity[1]?.toLowerCase() === "x"
            ? parseInt(entity.slice(2), 16)
            : Number(entity.slice(1));
        return Number.isSafeInteger(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : "";
      }
    }
  });
}

function attributesOf(source: string): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const match of source.matchAll(/([\w:-]+)="([^"]*)"/gu))
    attributes.set(match[1]!, unescapeXml(match[2]!));
  return attributes;
}

/** One uiautomator node as an element, or null for layout with no name or action. */
function androidElement(
  attributes: Map<string, string>,
  box: { left: number; top: number; w: number; h: number },
  ref: number,
): NativeScreenElement | null {
  const label = clip(attributes.get("text")) ?? clip(attributes.get("content-desc"));
  const id = clip(attributes.get("resource-id"));
  const interactive =
    ["clickable", "long-clickable", "checkable"].some((key) => attributes.get(key) === "true") ||
    (attributes.get("class") ?? "").endsWith("EditText");
  if (!label && !interactive) return null;
  return {
    ref,
    role: clip(attributes.get("class")) ?? "View",
    ...(label ? { label } : {}),
    ...(id ? { id } : {}),
    x: Math.round(box.left + box.w / 2),
    y: Math.round(box.top + box.h / 2),
    width: box.w,
    height: box.h,
    enabled: attributes.get("enabled") !== "false",
    ...(attributes.get("focused") === "true" ? { focused: true } : {}),
    interactive,
  };
}

/** Reads `uiautomator dump` output. Nodes without a name or action are layout and are dropped. */
export function parseAndroidHierarchy(xml: string): NativeScreenSnapshot {
  let width = 0;
  let height = 0;
  const elements: NativeScreenElement[] = [];
  let truncated = false;
  for (const node of xml.matchAll(/<node\b([^>]*?)\/?>/gu)) {
    const attributes = attributesOf(node[1] ?? "");
    const bounds = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/u.exec(attributes.get("bounds") ?? "");
    if (!bounds) continue;
    const [left, top, right, bottom] = bounds.slice(1).map(Number) as [
      number,
      number,
      number,
      number,
    ];
    if (width === 0) {
      width = right;
      height = bottom;
    }
    if (right <= left || bottom <= top) continue;
    const element = androidElement(
      attributes,
      { left, top, w: right - left, h: bottom - top },
      elements.length,
    );
    if (!element) continue;
    if (elements.length >= MAX_SCREEN_ELEMENTS) {
      truncated = true;
      break;
    }
    elements.push(element);
  }
  return { width, height, elements, truncated };
}

/** The XCTest helper reports frames in points plus the screen's size in points. */
/** XCUIElement.ElementType raw values, by number; the helper cannot print their names. */
const IOS_TYPES = [
  "Any",
  "Other",
  "Application",
  "Group",
  "Window",
  "Sheet",
  "Drawer",
  "Alert",
  "Dialog",
  "Button",
  "RadioButton",
  "RadioGroup",
  "CheckBox",
  "DisclosureTriangle",
  "PopUpButton",
  "ComboBox",
  "MenuButton",
  "ToolbarButton",
  "Popover",
  "Keyboard",
  "Key",
  "NavigationBar",
  "TabBar",
  "TabGroup",
  "Toolbar",
  "StatusBar",
  "Table",
  "TableRow",
  "TableColumn",
  "Outline",
  "OutlineRow",
  "Browser",
  "CollectionView",
  "Slider",
  "PageIndicator",
  "ProgressIndicator",
  "ActivityIndicator",
  "SegmentedControl",
  "Picker",
  "PickerWheel",
  "Switch",
  "Toggle",
  "Link",
  "Image",
  "Icon",
  "SearchField",
  "ScrollView",
  "ScrollBar",
  "StaticText",
  "TextField",
  "SecureTextField",
  "DatePicker",
  "TextView",
  "Menu",
  "MenuItem",
  "MenuBar",
  "MenuBarItem",
  "Map",
  "WebView",
  "IncrementArrow",
  "DecrementArrow",
  "Timeline",
  "RatingIndicator",
  "ValueIndicator",
  "SplitGroup",
  "Splitter",
  "RelevanceIndicator",
  "ColorWell",
  "HelpTag",
  "Matte",
  "DockItem",
  "Ruler",
  "RulerMarker",
  "Grid",
  "LevelIndicator",
  "Cell",
  "LayoutArea",
  "LayoutItem",
  "Handle",
  "Stepper",
  "Tab",
  "TouchBar",
  "StatusItem",
] as const;

export interface IosHelperElements {
  width: number;
  height: number;
  truncated?: boolean;
  elements: Array<{
    type?: number;
    role?: string;
    label?: string;
    id?: string;
    value?: string;
    x: number;
    y: number;
    w: number;
    h: number;
    enabled?: boolean;
    focused?: boolean;
    interactive?: boolean;
  }>;
}

/** Scales the helper's points to the pixels of the screenshot an agent sees. */
export function iosSnapshot(
  helper: IosHelperElements,
  pixels: { width: number; height: number },
): NativeScreenSnapshot {
  if (!(helper.width > 0) || !(helper.height > 0)) throw new Error("IOS_XCTEST_ELEMENTS_INVALID");
  const sx = pixels.width / helper.width;
  const sy = pixels.height / helper.height;
  const elements: NativeScreenElement[] = [];
  let truncated = helper.truncated === true;
  for (const item of helper.elements) {
    if (![item.x, item.y, item.w, item.h].every(Number.isFinite) || item.w <= 0 || item.h <= 0)
      continue;
    // Overlays and scrolled-away rows sit outside the screen.
    const cx = item.x + item.w / 2;
    const cy = item.y + item.h / 2;
    if (cx < 0 || cy < 0 || cx > helper.width || cy > helper.height) continue;
    if (elements.length >= MAX_SCREEN_ELEMENTS) {
      truncated = true;
      break;
    }
    const label = clip(item.label);
    const id = clip(item.id);
    const value = clip(item.value);
    elements.push({
      ref: elements.length,
      role:
        clip(item.role) ?? (item.type !== undefined ? IOS_TYPES[item.type] : undefined) ?? "Other",
      ...(label ? { label } : {}),
      ...(id ? { id } : {}),
      ...(value ? { value } : {}),
      x: Math.round((item.x + item.w / 2) * sx),
      y: Math.round((item.y + item.h / 2) * sy),
      width: Math.round(item.w * sx),
      height: Math.round(item.h * sy),
      enabled: item.enabled !== false,
      ...(item.focused ? { focused: true } : {}),
      interactive: item.interactive === true,
    });
  }
  return { width: pixels.width, height: pixels.height, elements, truncated };
}
