import { useBrowserStore } from "@/desktop/browser/store";

/**
 * A Bot's saved browser is one tab of one desktop app, and the saved record reaches every device.
 * Only the device that has the tab may mount it; every other one watches and controls it through
 * the computer's live view.
 */
export function useBrowserOnThisDevice<T extends { browserId: string }>(
  browser: T | undefined,
): T | undefined {
  const here = useBrowserStore((state) =>
    browser ? Object.hasOwn(state.browsersById, browser.browserId) : false,
  );
  return here ? browser : undefined;
}
