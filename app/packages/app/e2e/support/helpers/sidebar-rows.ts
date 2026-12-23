import type { BrowserContext } from "@playwright/test";
import {
  resolveSidebarNavItems,
  setSidebarNavItemVisible,
  type BuiltinSidebarItemId,
  type SidebarNavPreference,
} from "@/sidebar-nav/model";

/** The preference Settings > Sidebar saves when a new user turns these rows on. */
function turnedOn(rows: readonly BuiltinSidebarItemId<"header">[]): SidebarNavPreference[] {
  return rows.reduce<SidebarNavPreference[]>((previous, key) => {
    const items = resolveSidebarNavItems({
      section: "header",
      pluginGroups: [],
      preferences: previous,
    });
    return setSidebarNavItemVisible({ items, key, visible: true, previous });
  }, []);
}

/**
 * A fresh install hides some sidebar rows. Seeded on the context so a second tab, which shares
 * storage, keeps them too; settings a test has already saved are left alone.
 */
export async function seedSidebarRows(
  context: BrowserContext,
  rows: readonly BuiltinSidebarItemId<"header">[],
): Promise<void> {
  if (rows.length === 0) return;
  await context.addInitScript((sidebarNavItems) => {
    if (localStorage.getItem("@paseo:app-settings")) return;
    localStorage.setItem(
      "@paseo:app-settings",
      JSON.stringify({ chatDisplay: "full", sidebarNavItems }),
    );
  }, turnedOn(rows));
}
