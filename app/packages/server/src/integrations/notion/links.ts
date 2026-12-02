export interface NotionPageLink {
  pageId: string;
}

/** Standard Copy link URLs contain the page UUID in their final path segment. */
export function parseNotionPageLink(value: string): NotionPageLink | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      !(
        url.hostname === "notion.so" ||
        url.hostname === "www.notion.so" ||
        /^[a-z\d-]+\.notion\.site$/u.test(url.hostname)
      )
    )
      return null;
    // A database view with a selected-page query is not an unambiguous page permalink.
    if (url.searchParams.has("p")) return null;
    const segment = url.pathname.replace(/\/$/u, "").split("/").pop() ?? "";
    const match =
      /(?:^|-)([a-f\d]{32}|[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/iu.exec(
        segment,
      );
    if (!match) return null;
    const id = match[1].replace(/-/gu, "").toLowerCase();
    return {
      pageId: `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`,
    };
  } catch {
    return null;
  }
}
