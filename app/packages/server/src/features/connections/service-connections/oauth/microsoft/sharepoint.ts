import { z } from "zod";
import {
  CONTENT_MAX_ITEMS,
  textOutcome,
  type ContentRequest,
  type ConnectionsReadOutcome,
} from "../content.js";
import {
  asCollection,
  formatScalar,
  graphGet,
  joinBlocks,
  joinLines,
  parseParams,
  readRecord,
  readString,
  resolveLimit,
  take,
  type MicrosoftAdapterPart,
} from "./shared.js";

const SEARCH_SITES = z
  .object({
    query: z.string().min(1).max(256),
    maxResults: z.number().int().min(1).max(CONTENT_MAX_ITEMS).optional(),
  })
  .strict();

const LIST_LISTS = z
  .object({
    siteId: z.string().min(1).max(2048),
    maxResults: z.number().int().min(1).max(CONTENT_MAX_ITEMS).optional(),
  })
  .strict();

const LIST_ITEMS = z
  .object({
    siteId: z.string().min(1).max(2048),
    listId: z.string().min(1).max(2048),
    maxResults: z.number().int().min(1).max(CONTENT_MAX_ITEMS).optional(),
  })
  .strict();

function renderSite(site: Record<string, unknown>): string {
  const displayName =
    readString(site, "displayName") ?? readString(site, "name") ?? "(unnamed site)";
  const lines = [displayName];
  const id = readString(site, "id");
  if (id) lines.push(`Id: ${id}`);
  const name = readString(site, "name");
  if (name) lines.push(`Name: ${name}`);
  const webUrl = readString(site, "webUrl");
  if (webUrl) lines.push(`Link: ${webUrl}`);
  return joinLines(lines);
}

function renderList(list: Record<string, unknown>): string {
  const lines = [readString(list, "displayName") ?? readString(list, "name") ?? "(unnamed list)"];
  const id = readString(list, "id");
  if (id) lines.push(`Id: ${id}`);
  const webUrl = readString(list, "webUrl");
  if (webUrl) lines.push(`Link: ${webUrl}`);
  return joinLines(lines);
}

function renderListItem(item: Record<string, unknown>, index: number): string {
  const fields = readRecord(item, "fields") ?? {};
  const title = readString(fields, "Title") ?? readString(fields, "Name") ?? `Item ${index + 1}`;
  const lines = [title];
  const id = readString(item, "id");
  if (id) lines.push(`Id: ${id}`);
  for (const [key, value] of Object.entries(fields)) {
    if (key === "Title" || key === "Name") continue;
    const rendered = formatScalar(value);
    if (rendered) lines.push(`${key}: ${rendered}`);
  }
  return joinLines(lines);
}

async function searchSites(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { query, maxResults } = parseParams(SEARCH_SITES, request.params);
  const limit = resolveLimit(maxResults);
  const payload = await graphGet(request, `/sites?search=${encodeURIComponent(query)}`);
  const sites = take(asCollection(payload), limit);
  const text =
    sites.length > 0 ? joinBlocks(sites.map((site) => renderSite(site))) : "No sites matched.";
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: `SharePoint sites: ${query}`,
    text,
  });
}

/** The only source of the `listId` that `list_items` requires. */
async function listLists(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { siteId, maxResults } = parseParams(LIST_LISTS, request.params);
  const limit = resolveLimit(maxResults);
  const payload = await graphGet(
    request,
    `/sites/${encodeURIComponent(siteId)}/lists?$top=${limit}&$select=id,name,displayName,webUrl`,
  );
  const lists = take(asCollection(payload), limit);
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: "SharePoint lists",
    text:
      lists.length > 0
        ? joinBlocks(lists.map((list) => renderList(list)))
        : "This site has no lists.",
  });
}

async function listItems(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { siteId, listId, maxResults } = parseParams(LIST_ITEMS, request.params);
  const limit = resolveLimit(maxResults);
  const payload = await graphGet(
    request,
    `/sites/${encodeURIComponent(siteId)}/lists/${encodeURIComponent(listId)}/items` +
      `?expand=fields&$top=${limit}`,
  );
  const items = take(asCollection(payload), limit);
  const text =
    items.length > 0
      ? joinBlocks(items.map((item, index) => renderListItem(item, index)))
      : "This list is empty.";
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: "SharePoint list items",
    text,
  });
}

export const SHAREPOINT: MicrosoftAdapterPart = {
  providerIds: ["sharepoint"],
  operations: {
    search_sites: SEARCH_SITES,
    list_lists: LIST_LISTS,
    list_items: LIST_ITEMS,
  },
  handlers: {
    search_sites: searchSites,
    list_lists: listLists,
    list_items: listItems,
  },
};
