import type { WorkspaceTab } from "@/workspace-tabs/model";

export interface OpenDocumentItem {
  tabId: string;
  /** Path relative to the workspace. */
  path: string;
  name: string;
  /** The folder the file sits in, or empty at the workspace root. */
  folder: string;
}

/** The workspace's open file tabs, each file once, in the order the tabs were given. */
export function selectOpenDocuments(tabs: readonly WorkspaceTab[]): OpenDocumentItem[] {
  const seen = new Set<string>();
  const items: OpenDocumentItem[] = [];
  for (const tab of tabs) {
    if (tab.target.kind !== "file") continue;
    const path = tab.target.path;
    if (!path || seen.has(path)) continue;
    seen.add(path);
    const cut = path.lastIndexOf("/");
    items.push({
      tabId: tab.tabId,
      path,
      name: cut < 0 ? path : path.slice(cut + 1),
      folder: cut < 0 ? "" : path.slice(0, cut),
    });
  }
  return items;
}
