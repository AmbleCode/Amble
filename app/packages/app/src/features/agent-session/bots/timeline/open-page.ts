import type { SongPagesResult } from "@getpaseo/protocol/song-pages";
import { importHostPages } from "../actions";
import { buildBotsPageLink, type DotsData } from "../model";
import { botsTimelineChat, type BotsTimelineContext } from "./model";
/** Explicit Open composes current host authorization and the existing conflict-preserving importer. */
export async function openBotsTimelinePage(
  context: BotsTimelineContext,
  result: { pageId: string; spaceId: string; deleted: boolean },
  ports: {
    data(): DotsData;
    current(): boolean;
    readPage(serverId: string, spaceId: string, pageId: string): Promise<SongPagesResult>;
    change(update: (data: DotsData) => DotsData): boolean;
    save(): Promise<void>;
    navigate(route: string): void;
  },
) {
  const original = botsTimelineChat(ports.data(), context);
  const space = ports
    .data()
    .spaces.find(
      (entry) =>
        entry.hostBinding?.serverId === context.serverId &&
        (entry.hostBinding.spaceId ?? entry.id) === result.spaceId,
    );
  if (!original || !space || result.deleted) throw Error("DOTS_LINK_UNAVAILABLE");
  const signature = JSON.stringify([original, space.hostBinding]);
  const check = () => {
    const chat = botsTimelineChat(ports.data(), context);
    const currentSpace = ports.data().spaces.find((entry) => entry.id === space.id);
    if (!ports.current() || JSON.stringify([chat, currentSpace?.hostBinding]) !== signature)
      throw Error("DOTS_CONTEXT_TARGET_CHANGED");
  };
  check();
  const pages = [];
  const seen = new Set<string>();
  let pageId: string | null = result.pageId;
  while (pageId) {
    if (seen.has(pageId) || seen.size >= 64) throw Error("DOTS_HOST_RESPONSE_INVALID");
    seen.add(pageId);
    const value = await ports.readPage(context.serverId, result.spaceId, pageId);
    check();
    if (value.type !== "page" || value.page.id !== pageId || value.page.spaceId !== result.spaceId)
      throw Error("DOTS_HOST_RESPONSE_INVALID");
    pages.unshift(value.page);
    pageId = value.page.parentId;
  }
  check();
  const merged = importHostPages(ports.data(), space.id, context.serverId, pages);
  if (merged.conflicts.length) throw Error("DOTS_PAGE_CONFLICT");
  if (!ports.change(() => merged.data)) throw Error("DOTS_IMPORT_FAILED");
  await ports.save();
  check();
  ports.navigate(buildBotsPageLink(space.id, result.pageId));
}
