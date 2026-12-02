import { z } from "zod";
import {
  ContextReadError,
  formatReadContext,
  readContextJson,
  type ContextEntry,
  type ReadContext,
} from "../context-reader/index.js";
import type { SentryIssueLink } from "./links.js";

const TimestampSchema = z.string().min(1).max(64);
const IssueSchema = z.object({
  id: z.string(),
  title: z.string(),
  culprit: z.string().nullish(),
  level: z.string().nullish(),
  status: z.string().nullish(),
  count: z.union([z.string(), z.number()]).nullish(),
  userCount: z.number().int().nullish(),
  firstSeen: TimestampSchema.nullish(),
  lastSeen: TimestampSchema.nullish(),
  metadata: z.object({ value: z.string().nullish(), type: z.string().nullish() }).nullish(),
});
const CommentSchema = z.object({
  id: z.string(),
  data: z.object({ text: z.string().nullish() }).nullish(),
  dateCreated: TimestampSchema.nullish(),
  user: z.object({ name: z.string().nullish() }).nullish(),
});

/** Sentry API, using an internal integration or user auth token as a Bearer credential. */
export async function fetchSentryContext(options: {
  token: string;
  link: SentryIssueLink;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<ReadContext> {
  const id = encodeURIComponent(options.link.issueId);
  const read = async <T>(path: string, schema: z.ZodType<T>): Promise<T> => {
    const payload = await readContextJson({
      provider: "Sentry",
      url: `https://sentry.io/api/0${path}`,
      authorization: `Bearer ${options.token}`,
      fetchImpl: options.fetchImpl,
      signal: options.signal,
    });
    const parsed = schema.safeParse(payload);
    if (!parsed.success)
      throw new ContextReadError("invalid_response", "Sentry returned an unexpected response.");
    return parsed.data;
  };
  const issue = await read(`/issues/${id}/`, IssueSchema);
  if (issue.id !== options.link.issueId) {
    throw new ContextReadError("invalid_response", "Sentry returned a different issue.");
  }
  const comments = await read(`/issues/${id}/comments/`, z.array(CommentSchema).max(50));
  const summary = [
    issue.metadata?.value ? `Message: ${issue.metadata.value}` : "",
    issue.culprit ? `Culprit: ${issue.culprit}` : "",
    issue.level ? `Level: ${issue.level}` : "",
    issue.status ? `Status: ${issue.status}` : "",
    issue.count === undefined || issue.count === null ? "" : `Events: ${issue.count}`,
    issue.userCount === undefined || issue.userCount === null ? "" : `Users: ${issue.userCount}`,
  ]
    .filter(Boolean)
    .join("\n");
  const entries: ContextEntry[] = [
    {
      id: issue.id,
      author: "Issue summary",
      timestamp: issue.lastSeen ?? issue.firstSeen ?? "1970-01-01T00:00:00.000Z",
      text: summary || "[No summary fields returned]",
    },
    ...comments.map((comment) => ({
      id: `comment-${comment.id}`,
      author: comment.user?.name ?? "Deleted user",
      timestamp: comment.dateCreated ?? issue.firstSeen ?? "1970-01-01T00:00:00.000Z",
      text: comment.data?.text || "[No text]",
    })),
  ];
  return formatReadContext({
    title: `Sentry: ${issue.title}`,
    notice:
      "Issue summary and up to 50 comments. Stack traces, event payloads, attachments and breadcrumbs are not fetched. Comment links resolve the issue; the linked comment may be outside this excerpt.",
    entries,
    truncated: comments.length >= 50,
  });
}
