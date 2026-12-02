import { z } from "zod";
import {
  ContextReadError,
  formatReadContext,
  readContextJson,
  type ContextEntry,
  type ReadContext,
} from "../context-reader/index.js";
import type { AirtableRecordLink } from "./links.js";

const RecordSchema = z.object({
  id: z.string(),
  createdTime: z.string().min(1).max(64),
  fields: z.record(z.string(), z.unknown()),
});
const CommentsSchema = z.object({
  comments: z
    .array(
      z.object({
        id: z.string(),
        text: z.string(),
        createdTime: z.string().min(1).max(64),
        author: z.object({ name: z.string().nullish() }).nullish(),
      }),
    )
    .max(50),
});

function fieldText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
}

/** Airtable Web API record, its fields and up to 50 comments. */
export async function fetchAirtableContext(options: {
  token: string;
  link: AirtableRecordLink;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<ReadContext> {
  const { baseId, tableId, recordId } = options.link;
  const recordUrl = `https://api.airtable.com/v0/${encodeURIComponent(baseId)}/${encodeURIComponent(tableId)}/${encodeURIComponent(recordId)}`;
  const read = async <T>(url: string, schema: z.ZodType<T>): Promise<T> => {
    const payload = await readContextJson({
      provider: "Airtable",
      url,
      authorization: `Bearer ${options.token}`,
      fetchImpl: options.fetchImpl,
      signal: options.signal,
    });
    const parsed = schema.safeParse(payload);
    if (!parsed.success)
      throw new ContextReadError("invalid_response", "Airtable returned an unexpected response.");
    return parsed.data;
  };
  const record = await read(recordUrl, RecordSchema);
  if (record.id !== recordId) {
    throw new ContextReadError("invalid_response", "Airtable returned a different record.");
  }
  const comments = await read(`${recordUrl}/comments`, CommentsSchema);
  const fields = Object.entries(record.fields)
    .slice(0, 100)
    .map(([name, value]) => `${name}: ${fieldText(value).slice(0, 4_000)}`)
    .join("\n");
  const entries: ContextEntry[] = [
    {
      id: recordId,
      author: "Record fields",
      timestamp: record.createdTime,
      text: fields || "[This record has no field values.]",
    },
    ...comments.comments.slice(0, 50).map((comment) => ({
      id: `comment-${comment.id}`,
      author: comment.author?.name ?? "Deleted user",
      timestamp: comment.createdTime,
      text: comment.text,
    })),
  ];
  const primary = Object.values(record.fields)
    .map(fieldText)
    .find((value) => value.trim().length > 0);
  return formatReadContext({
    title: `Airtable: ${(primary ?? recordId).slice(0, 200)}`,
    notice:
      "Record fields and up to 50 comments. Field values are formatted as text; attachments and linked records are not downloaded. Comment links resolve the record; the linked comment may be outside this excerpt.",
    entries,
    truncated: comments.comments.length >= 50,
  });
}
