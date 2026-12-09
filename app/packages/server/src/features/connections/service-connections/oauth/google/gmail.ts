import { z } from "zod";
import {
  CONTENT_MAX_ITEMS,
  fetchJson,
  htmlToText,
  textOutcome,
  type ConnectionsReadOutcome,
} from "../content.js";
import {
  decodeBase64Url,
  limitItems,
  parseResponse,
  type GoogleExecuteContext,
  type GoogleService,
} from "./shared.js";

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";

const SearchMailParamsSchema = z.strictObject({
  query: z.string().min(1).max(512),
  maxResults: z.number().int().min(1).max(CONTENT_MAX_ITEMS).optional(),
});

const ListRecentMailParamsSchema = z.strictObject({
  maxResults: z.number().int().min(1).max(CONTENT_MAX_ITEMS).optional(),
});
const RECENT_DEFAULT_ITEMS = 10;

const GetMailParamsSchema = z.strictObject({
  messageId: z.string().min(1).max(256),
});

interface MailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: MailPart[];
}

const MailPartSchema: z.ZodType<MailPart> = z.lazy(() =>
  z.object({
    mimeType: z.string().optional(),
    body: z.object({ data: z.string().optional() }).optional(),
    parts: z.array(MailPartSchema).optional(),
  }),
);

const MailPayloadSchema = z.object({
  headers: z.array(z.object({ name: z.string(), value: z.string() })).optional(),
  mimeType: z.string().optional(),
  body: z.object({ data: z.string().optional() }).optional(),
  parts: z.array(MailPartSchema).optional(),
});

const MailMessageSchema = z.object({
  snippet: z.string().optional(),
  payload: MailPayloadSchema.optional(),
});

const MailListSchema = z.object({
  messages: z.array(z.object({ id: z.string().min(1) })).optional(),
});

type MailPayload = z.infer<typeof MailPayloadSchema>;

function findEncodedBody(part: MailPart | undefined, mimeType: string): string | null {
  if (!part) return null;
  if (part.mimeType === mimeType && part.body?.data) return part.body.data;
  for (const child of part.parts ?? []) {
    const found = findEncodedBody(child, mimeType);
    if (found) return found;
  }
  return null;
}

/** Prefer the plain-text alternative, then strip the HTML alternative. */
function renderBody(part: MailPart | undefined): string | null {
  const plain = findEncodedBody(part, "text/plain");
  if (plain) return decodeBase64Url(plain);
  const html = findEncodedBody(part, "text/html");
  if (html) return htmlToText(decodeBase64Url(html));
  return part?.body?.data ? decodeBase64Url(part.body.data) : null;
}

/** The ID line is what `get_mail` takes, so every listed message carries it. */
function renderHeaders(messageId: string, payload: MailPayload | undefined): string[] {
  const headers = new Map<string, string>();
  for (const header of payload?.headers ?? []) {
    headers.set(header.name.toLowerCase(), header.value);
  }
  return [
    `ID: ${messageId}`,
    `Subject: ${headers.get("subject") ?? "(none)"}`,
    `From: ${headers.get("from") ?? "(unknown)"}`,
    `Date: ${headers.get("date") ?? "(unknown)"}`,
  ];
}

async function readMessage(context: GoogleExecuteContext, messageId: string): Promise<string> {
  const url = `${GMAIL_API}/messages/${encodeURIComponent(messageId)}?format=full`;
  const message = parseResponse(
    MailMessageSchema,
    await fetchJson(context.fetchImpl, url, context.accessToken, context.signal),
  );
  return [
    ...renderHeaders(messageId, message.payload),
    "",
    renderBody(message.payload) ?? "(no readable body)",
  ].join("\n");
}

/** Headers and the provider's snippet only; `get_mail` reads a body. */
async function readSummary(context: GoogleExecuteContext, messageId: string): Promise<string> {
  const url =
    `${GMAIL_API}/messages/${encodeURIComponent(messageId)}?format=metadata` +
    "&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date";
  const message = parseResponse(
    MailMessageSchema,
    await fetchJson(context.fetchImpl, url, context.accessToken, context.signal),
  );
  const lines = renderHeaders(messageId, message.payload);
  if (message.snippet) lines.push(`Preview: ${message.snippet}`);
  return lines.join("\n");
}

/** Newest inbox mail first, which is the order Gmail lists messages in. */
async function listRecentMail(context: GoogleExecuteContext): Promise<ConnectionsReadOutcome> {
  const params = ListRecentMailParamsSchema.parse(context.params);
  const limit = params.maxResults ?? RECENT_DEFAULT_ITEMS;
  const listed = parseResponse(
    MailListSchema,
    await fetchJson(
      context.fetchImpl,
      `${GMAIL_API}/messages?labelIds=INBOX&maxResults=${limit}`,
      context.accessToken,
      context.signal,
    ),
  );
  const blocks: string[] = [];
  for (const message of (listed.messages ?? []).slice(0, limit)) {
    blocks.push(await readSummary(context, message.id));
  }
  return textOutcome({
    providerId: "gmail",
    operation: "list_recent_mail",
    title: "Recent mail",
    text: blocks.length > 0 ? blocks.join("\n\n---\n\n") : "The inbox is empty.",
  });
}

async function searchMail(context: GoogleExecuteContext): Promise<ConnectionsReadOutcome> {
  const params = SearchMailParamsSchema.parse(context.params);
  const limit = Math.min(params.maxResults ?? CONTENT_MAX_ITEMS, CONTENT_MAX_ITEMS);
  const url = `${GMAIL_API}/messages?q=${encodeURIComponent(params.query)}&maxResults=${limit}`;
  const listed = parseResponse(
    MailListSchema,
    await fetchJson(context.fetchImpl, url, context.accessToken, context.signal),
  );
  const messages = limitItems(listed.messages ?? []).slice(0, limit);
  if (messages.length === 0) {
    return textOutcome({
      providerId: "gmail",
      operation: "search_mail",
      title: "Mail search",
      text: "No messages matched that search.",
    });
  }
  const blocks: string[] = [];
  for (const message of messages) {
    blocks.push(await readMessage(context, message.id));
  }
  return textOutcome({
    providerId: "gmail",
    operation: "search_mail",
    title: `Mail: ${params.query}`,
    text: blocks.join("\n\n---\n\n"),
  });
}

async function getMail(context: GoogleExecuteContext): Promise<ConnectionsReadOutcome> {
  const params = GetMailParamsSchema.parse(context.params);
  return textOutcome({
    providerId: "gmail",
    operation: "get_mail",
    title: "Mail message",
    text: await readMessage(context, params.messageId),
  });
}

export const GMAIL_SERVICE: GoogleService = {
  providerId: "gmail",
  operations: {
    list_recent_mail: { schema: ListRecentMailParamsSchema, execute: listRecentMail },
    search_mail: { schema: SearchMailParamsSchema, execute: searchMail },
    get_mail: { schema: GetMailParamsSchema, execute: getMail },
  },
};
