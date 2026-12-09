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
  asRecord,
  doubleQuoted,
  formatAddress,
  graphGet,
  joinBlocks,
  joinLines,
  parseParams,
  readArray,
  readRecord,
  readString,
  resolveLimit,
  take,
  type MicrosoftAdapterPart,
} from "./shared.js";

const SEARCH_MAIL = z
  .object({
    query: z.string().min(1).max(512),
    maxResults: z.number().int().min(1).max(CONTENT_MAX_ITEMS).optional(),
  })
  .strict();

const LIST_RECENT_MAIL = z
  .object({
    maxResults: z.number().int().min(1).max(CONTENT_MAX_ITEMS).optional(),
  })
  .strict();
const RECENT_DEFAULT_ITEMS = 10;
const SUMMARY_SELECT = "$select=id,subject,from,receivedDateTime,bodyPreview";

const GET_MESSAGE = z
  .object({
    messageId: z.string().min(1).max(2048),
  })
  .strict();

function renderRecipients(message: Record<string, unknown>): string[] {
  const recipients = readArray(message, "toRecipients") ?? [];
  return recipients.map((recipient) => formatAddress(recipient));
}

function renderMessage(message: Record<string, unknown>): string {
  const subject = readString(message, "subject") ?? "(no subject)";
  const from = formatAddress(message.from);
  const received = readString(message, "receivedDateTime") ?? "Unknown date";
  const preview = readString(message, "bodyPreview");
  const lines = [subject, `From: ${from}`, `Received: ${received}`];
  if (preview) lines.push(`Preview: ${preview}`);
  // `get_message` takes this value.
  const id = readString(message, "id");
  if (id) lines.push(`Id: ${id}`);
  return joinLines(lines);
}

async function searchMail(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { query, maxResults } = parseParams(SEARCH_MAIL, request.params);
  const limit = resolveLimit(maxResults);
  const payload = await graphGet(
    request,
    `/me/messages?$search=${encodeURIComponent(doubleQuoted(query))}&$top=${limit}` +
      `&${SUMMARY_SELECT}`,
  );
  const messages = take(asCollection(payload), limit);
  const text =
    messages.length > 0
      ? joinBlocks(messages.map((message) => renderMessage(message)))
      : "No messages matched that search.";
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: `Mail search: ${query}`,
    text,
  });
}

/** Newest inbox mail first. `$search` cannot be ordered, so this is its own read. */
async function listRecentMail(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { maxResults } = parseParams(LIST_RECENT_MAIL, request.params);
  const limit = resolveLimit(maxResults ?? RECENT_DEFAULT_ITEMS);
  const payload = await graphGet(
    request,
    `/me/mailFolders/inbox/messages?$orderby=${encodeURIComponent("receivedDateTime desc")}` +
      `&$top=${limit}&${SUMMARY_SELECT}`,
  );
  const messages = take(asCollection(payload), limit);
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: "Recent mail",
    text:
      messages.length > 0
        ? joinBlocks(messages.map((message) => renderMessage(message)))
        : "The inbox is empty.",
  });
}

async function getMessage(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { messageId } = parseParams(GET_MESSAGE, request.params);
  const payload = await graphGet(
    request,
    `/me/messages/${encodeURIComponent(messageId)}` +
      "?$select=subject,from,toRecipients,receivedDateTime,body",
  );
  const message = asRecord(payload);
  const subject = readString(message, "subject") ?? "(no subject)";
  const body = readRecord(message, "body");
  const contentType = body ? readString(body, "contentType")?.toLowerCase() : undefined;
  const content = body ? readString(body, "content") : undefined;
  let renderedBody = "(No message body.)";
  if (content) {
    renderedBody = contentType === "text" ? content : htmlToText(content);
  }
  const lines = [
    subject,
    `From: ${formatAddress(message.from)}`,
    `To: ${renderRecipients(message).join(", ") || "Unknown"}`,
    `Received: ${readString(message, "receivedDateTime") ?? "Unknown date"}`,
    "",
    renderedBody,
  ];
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: subject,
    text: joinLines(lines),
  });
}

export const OUTLOOK: MicrosoftAdapterPart = {
  providerIds: ["outlook"],
  operations: {
    list_recent_mail: LIST_RECENT_MAIL,
    search_mail: SEARCH_MAIL,
    get_message: GET_MESSAGE,
  },
  handlers: {
    list_recent_mail: listRecentMail,
    search_mail: searchMail,
    get_message: getMessage,
  },
};
