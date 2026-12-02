import { z } from "zod";
import {
  CONTENT_MAX_ITEMS,
  ContentRequestError,
  textOutcome,
  type ContentRequest,
  type ConnectionsReadOutcome,
} from "../content.js";
import {
  asCollection,
  asRecord,
  graphGet,
  graphGetText,
  joinBlocks,
  joinLines,
  parseParams,
  readNumber,
  readRecord,
  readString,
  resolveLimit,
  singleQuoted,
  take,
  type MicrosoftAdapterPart,
} from "./shared.js";

const LIST_FILES = z
  .object({
    query: z.string().min(1).max(512).optional(),
    maxResults: z.number().int().min(1).max(CONTENT_MAX_ITEMS).optional(),
  })
  .strict();

const GET_ITEM = z
  .object({
    itemId: z.string().min(1).max(2048),
  })
  .strict();

const ITEM_SELECT = "$select=id,name,file,lastModifiedDateTime,webUrl";
const TEXT_APPLICATION_TYPES = new Set([
  "application/json",
  "application/xml",
  "application/javascript",
  "application/typescript",
  "application/x-yaml",
  "application/yaml",
  "application/x-sh",
  "application/sql",
]);

function isTextMime(mimeType: string): boolean {
  const normalized = mimeType.toLowerCase();
  return normalized.startsWith("text/") || TEXT_APPLICATION_TYPES.has(normalized);
}

function fileMimeType(item: Record<string, unknown>): string | undefined {
  const file = readRecord(item, "file");
  return file ? readString(file, "mimeType") : undefined;
}

function renderItem(item: Record<string, unknown>): string {
  const name = readString(item, "name") ?? "(unnamed)";
  const mimeType = fileMimeType(item);
  const kind = mimeType ?? (readRecord(item, "folder") ? "Folder" : "Unknown type");
  const lines = [name, `Type: ${kind}`];
  const id = readString(item, "id");
  if (id) lines.push(`Id: ${id}`);
  const modified = readString(item, "lastModifiedDateTime");
  if (modified) lines.push(`Modified: ${modified}`);
  const size = readNumber(item, "size");
  if (size !== undefined) lines.push(`Size: ${size} bytes`);
  const webUrl = readString(item, "webUrl");
  if (webUrl) lines.push(`Link: ${webUrl}`);
  return joinLines(lines);
}

async function listFiles(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { query, maxResults } = parseParams(LIST_FILES, request.params);
  const limit = resolveLimit(maxResults);
  const path = query
    ? `/me/drive/search(q=${encodeURIComponent(singleQuoted(query))})`
    : `/me/drive/root/children?$top=${limit}&${ITEM_SELECT}`;
  const payload = await graphGet(request, path);
  const items = take(asCollection(payload), limit);
  let text = "This folder is empty.";
  if (items.length > 0) text = joinBlocks(items.map((item) => renderItem(item)));
  else if (query) text = "No files matched that search.";
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: query ? `OneDrive search: ${query}` : "OneDrive files",
    text,
  });
}

async function getItem(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { itemId } = parseParams(GET_ITEM, request.params);
  const encodedId = encodeURIComponent(itemId);
  const payload = await graphGet(request, `/me/drive/items/${encodedId}`);
  const item = asRecord(payload);
  const name = readString(item, "name") ?? "(unnamed)";
  const mimeType = fileMimeType(item);
  let text = renderItem(item);
  if (!mimeType) {
    text = `${text}\n\n(No downloadable file content.)`;
  } else if (!isTextMime(mimeType)) {
    text = `${text}\n\n(Binary file: ${mimeType}. Metadata only.)`;
  } else {
    try {
      const content = await graphGetText(request, `/me/drive/items/${encodedId}/content`);
      text = `${text}\n\n${content}`;
    } catch (error) {
      if (error instanceof ContentRequestError && error.code !== "failed") throw error;
      text = `${text}\n\n(File content could not be read.)`;
    }
  }
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: name,
    text,
  });
}

export const ONEDRIVE: MicrosoftAdapterPart = {
  providerIds: ["onedrive"],
  operations: {
    list_files: LIST_FILES,
    get_item: GET_ITEM,
  },
  handlers: {
    list_files: listFiles,
    get_item: getItem,
  },
};
