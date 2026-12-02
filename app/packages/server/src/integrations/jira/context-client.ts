import { z } from "zod";
import {
  ContextReadError,
  formatReadContext,
  readContextJson,
  type ReadContext,
} from "../context-reader/index.js";
import { jiraAuthorization, type JiraIssueLink } from "./context-links.js";

const TimestampSchema = z.string().min(1).max(64);
const AuthorSchema = z.object({ displayName: z.string() }).nullish();
const IssueSchema = z.object({
  id: z.string(),
  key: z.string(),
  fields: z.object({
    summary: z.string(),
    description: z.unknown().optional(),
    created: TimestampSchema,
    status: z.object({ name: z.string() }).nullish(),
    reporter: AuthorSchema,
    project: z.object({ key: z.string(), name: z.string() }).nullish(),
  }),
});
const CommentsSchema = z.object({
  comments: z
    .array(
      z.object({
        id: z.string(),
        body: z.unknown().optional(),
        created: TimestampSchema,
        author: AuthorSchema,
      }),
    )
    .max(50),
  total: z.number().int().nonnegative(),
});

interface AdfNode {
  type?: unknown;
  text?: unknown;
  content?: unknown;
}

const BLOCK_TYPES = new Set([
  "doc",
  "paragraph",
  "heading",
  "blockquote",
  "bulletList",
  "orderedList",
  "listItem",
  "codeBlock",
  "panel",
  "table",
  "tableRow",
  "tableCell",
  "tableHeader",
]);

/** Flatten Atlassian Document Format without trusting its depth or size. */
export function jiraText(value: unknown, depth = 0): string {
  if (typeof value === "string") return value.slice(0, 32_000);
  if (depth > 12 || !value || typeof value !== "object") return "";
  const node = value as AdfNode;
  if (typeof node.text === "string") return node.text;
  if (node.type === "hardBreak") return "\n";
  const content = Array.isArray(node.content) ? node.content.slice(0, 1_000) : [];
  const body = content.map((child) => jiraText(child, depth + 1)).join("");
  return (typeof node.type === "string" && BLOCK_TYPES.has(node.type) ? `${body}\n` : body).slice(
    0,
    32_000,
  );
}

/** Jira Cloud REST v3 issue, description and first 50 comments. */
export async function fetchJiraContext(options: {
  token: string;
  link: JiraIssueLink;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<ReadContext> {
  const { link } = options;
  const api = `${link.site}/rest/api/3`;
  const authorization = jiraAuthorization(options.token);
  const read = async <T>(path: string, schema: z.ZodType<T>): Promise<T> => {
    const payload = await readContextJson({
      provider: "Jira",
      url: `${api}${path}`,
      authorization,
      headers: { "user-agent": "Amble-context-reader" },
      fetchImpl: options.fetchImpl,
      signal: options.signal,
    });
    const parsed = schema.safeParse(payload);
    if (!parsed.success)
      throw new ContextReadError("invalid_response", "Jira returned an unexpected response.");
    return parsed.data;
  };
  const encoded = encodeURIComponent(link.key);
  const issue = await read(`/issue/${encoded}`, IssueSchema);
  if (issue.key.toUpperCase() !== link.key) {
    throw new ContextReadError(
      "not_found",
      "Jira could not match that issue to the linked site. Copy its current link and try again.",
    );
  }
  const comments = await read(
    `/issue/${encoded}/comment?startAt=0&maxResults=50&orderBy=created`,
    CommentsSchema,
  );
  const status = issue.fields.status?.name;
  return formatReadContext({
    title: `Jira ${issue.key}: ${issue.fields.summary}${status ? ` [${status}]` : ""}`,
    notice:
      "Issue description and the first 50 comments in creation order. Comment links resolve the issue; the linked comment may be outside this excerpt. Attachments, linked issues and changelog entries are not fetched.",
    entries: [
      {
        id: issue.key,
        author: issue.fields.reporter?.displayName ?? "Issue description",
        timestamp: issue.fields.created,
        text: jiraText(issue.fields.description) || "[No description]",
      },
      ...comments.comments.map((comment) => ({
        id: `comment-${comment.id}`,
        author: comment.author?.displayName ?? "Deleted user",
        timestamp: comment.created,
        text: jiraText(comment.body) || "[No text]",
      })),
    ],
    truncated: comments.total > comments.comments.length,
  });
}
