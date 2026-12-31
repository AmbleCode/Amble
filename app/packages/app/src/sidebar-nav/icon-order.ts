/** A footer plugin's key on the row; a header item's key is its own. */
export function footerIconKey(key: string): string {
  return key.startsWith("plugin:") ? `footer:${key}` : key;
}

/**
 * The order of the icons on the sidebar's bottom row. The person's saved order leads; an icon it
 * does not name yet goes after the icon that precedes it by default.
 */
export function applyIconOrder(
  defaults: readonly string[],
  saved: readonly string[],
): readonly string[] {
  const present = new Set(defaults);
  const result = [...new Set(saved.filter((key) => present.has(key)))];
  const placed = new Set(result);
  defaults.forEach((key, index) => {
    if (placed.has(key)) return;
    const before = defaults
      .slice(0, index)
      .toReversed()
      .find((candidate) => placed.has(candidate));
    result.splice(before === undefined ? 0 : result.indexOf(before) + 1, 0, key);
    placed.add(key);
  });
  return result;
}

/**
 * Writes a new order of the icons on screen into the saved one. Saved icons that are not on screen
 * (a disconnected plugin, Usage while it has its own row) keep their places.
 */
export function mergeIconOrder(saved: readonly string[], shown: readonly string[]): string[] {
  const moved = new Set(shown);
  const queue = [...shown];
  const result: string[] = [];
  for (const key of saved) {
    if (!moved.has(key)) result.push(key);
    else if (queue.length > 0) result.push(queue.shift() as string);
  }
  return [...result, ...queue];
}

/** Moves a saved icon to the front. An order that does not name it is returned as it is. */
export function iconFirst(order: readonly string[], key: string): string[] {
  if (!order.includes(key)) return [...order];
  return [key, ...order.filter((entry) => entry !== key)];
}

/** Moves one icon to another's place, as a drag or a move button does. */
export function moveIcon(order: readonly string[], key: string, overKey: string): string[] {
  const from = order.indexOf(key);
  const to = order.indexOf(overKey);
  const next = [...order];
  if (from === -1 || to === -1) return next;
  next.splice(from, 1);
  next.splice(to, 0, key);
  return next;
}

export interface SidebarIconRowSplit {
  /** How many of the ordered icons are drawn in the row. The rest go behind the caret. */
  inline: number;
  /** Whether Help keeps its place in the row. */
  helpInline: boolean;
  overflow: boolean;
}

/** Measured widths land a hair under the exact sum of their parts. */
const MEASUREMENT_TOLERANCE = 0.5;

/**
 * Splits the row. The account or Settings always stays; then icons fill the row in the person's
 * order. When they do not all fit, the caret takes a slot and Help goes behind it first.
 */
export function splitSidebarIconRow(input: {
  width: number;
  slot: number;
  icons: number;
  /** Controls fixed at the end of the row, Help not counted. */
  fixed: number;
  help: boolean;
  /** The caret is there even when everything fits, because it holds more than icons. */
  alwaysOverflow?: boolean;
}): SidebarIconRowSplit {
  const slots = Math.floor((input.width + MEASUREMENT_TOLERANCE) / Math.max(input.slot, 1));
  const help = input.help ? 1 : 0;
  const caret = input.alwaysOverflow ? 1 : 0;
  if (slots >= input.icons + input.fixed + help + caret) {
    return { inline: input.icons, helpInline: input.help, overflow: Boolean(input.alwaysOverflow) };
  }
  const inline = Math.min(input.icons, Math.max(0, slots - input.fixed - 1));
  return { inline, helpInline: false, overflow: true };
}
