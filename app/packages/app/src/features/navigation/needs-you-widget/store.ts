// The "Needs you" widget is an iOS extension; desktop, web and Android keep the writer inactive.
import type { NeedsYouWidgetSnapshot } from "./snapshot";

export function isNeedsYouWidgetAvailable(): boolean {
  return false;
}

export async function writeNeedsYouWidgetSnapshot(
  _snapshot: NeedsYouWidgetSnapshot,
): Promise<void> {}

export async function clearNeedsYouWidgetSnapshot(): Promise<void> {}
