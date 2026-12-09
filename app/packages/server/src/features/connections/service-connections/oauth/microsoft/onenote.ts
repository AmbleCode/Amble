import { z } from "zod";
import {
  CONTENT_MAX_ITEMS,
  htmlToText,
  textOutcome,
  type ContentRequest,
  type ConnectionsReadOutcome,
} from "../content.js";
import {
  asCollection,
  graphGet,
  graphGetText,
  joinBlocks,
  joinLines,
  parseParams,
  readRecord,
  readString,
  resolveLimit,
  take,
  type MicrosoftAdapterPart,
} from "./shared.js";

const LIST_NOTEBOOKS = z.object({}).strict();

const LIST_PAGES = z
  .object({
    sectionId: z.string().min(1).max(2048).optional(),
    maxResults: z.number().int().min(1).max(CONTENT_MAX_ITEMS).optional(),
  })
  .strict();

const GET_PAGE = z
  .object({
    pageId: z.string().min(1).max(2048),
  })
  .strict();

function renderNotebook(notebook: Record<string, unknown>): string {
  const displayName = readString(notebook, "displayName") ?? "(unnamed notebook)";
  const lines = [displayName];
  const id = readString(notebook, "id");
  if (id) lines.push(`Id: ${id}`);
  const modified = readString(notebook, "lastModifiedDateTime");
  if (modified) lines.push(`Modified: ${modified}`);
  return joinLines(lines);
}

function renderPage(page: Record<string, unknown>): string {
  const title = readString(page, "title") ?? "(untitled page)";
  const lines = [title];
  const id = readString(page, "id");
  if (id) lines.push(`Id: ${id}`);
  const created = readString(page, "createdDateTime");
  if (created) lines.push(`Created: ${created}`);
  const modified = readString(page, "lastModifiedDateTime");
  if (modified) lines.push(`Modified: ${modified}`);
  // Graph expands the parent section by default; `list_pages` takes its ID.
  const section = readRecord(page, "parentSection");
  const sectionId = section ? readString(section, "id") : undefined;
  if (section && sectionId) {
    lines.push(`Section: ${readString(section, "displayName") ?? "(unnamed section)"}`);
    lines.push(`Section id: ${sectionId}`);
  }
  return joinLines(lines);
}

function htmlTitle(html: string): string | undefined {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = match ? htmlToText(match[1]) : "";
  return title.length > 0 ? title : undefined;
}

async function listNotebooks(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  parseParams(LIST_NOTEBOOKS, request.params);
  const payload = await graphGet(request, "/me/onenote/notebooks");
  const notebooks = take(asCollection(payload), CONTENT_MAX_ITEMS);
  const text =
    notebooks.length > 0
      ? joinBlocks(notebooks.map((notebook) => renderNotebook(notebook)))
      : "No notebooks found.";
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: "OneNote notebooks",
    text,
  });
}

async function listPages(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { sectionId, maxResults } = parseParams(LIST_PAGES, request.params);
  const limit = resolveLimit(maxResults);
  const path = sectionId
    ? `/me/onenote/sections/${encodeURIComponent(sectionId)}/pages`
    : "/me/onenote/pages";
  const payload = await graphGet(request, path);
  const pages = take(asCollection(payload), limit);
  const text =
    pages.length > 0 ? joinBlocks(pages.map((page) => renderPage(page))) : "No pages found.";
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: "OneNote pages",
    text,
  });
}

async function getPage(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { pageId } = parseParams(GET_PAGE, request.params);
  const html = await graphGetText(
    request,
    `/me/onenote/pages/${encodeURIComponent(pageId)}/content`,
  );
  const text = htmlToText(html);
  const title = htmlTitle(html);
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    ...(title ? { title } : {}),
    text: text.length > 0 ? text : "This page has no readable content.",
  });
}

export const ONENOTE: MicrosoftAdapterPart = {
  providerIds: ["onenote"],
  operations: {
    list_notebooks: LIST_NOTEBOOKS,
    list_pages: LIST_PAGES,
    get_page: GET_PAGE,
  },
  handlers: {
    list_notebooks: listNotebooks,
    list_pages: listPages,
    get_page: getPage,
  },
};
