import { z } from "zod";
import {
  ContextReadError,
  formatReadContext,
  readContextJson,
  type ContextEntry,
  type ReadContext,
} from "../context-reader/index.js";
import { parseGitHubContextLink, type GitHubContextLink } from "./context-links.js";

const UserSchema = z.object({ login: z.string() }).nullable();
const TimestampSchema = z.string().datetime({ offset: true });
const SubjectSchema = z.object({
  number: z.number().int(),
  title: z.string(),
  body: z.string().nullable(),
  html_url: z.string(),
  created_at: TimestampSchema,
  user: UserSchema,
});
const CommentSchema = z.object({
  id: z.number().int(),
  body: z.string(),
  created_at: TimestampSchema,
  user: UserSchema,
});
const ReviewSchema = z.object({
  id: z.number().int(),
  body: z.string(),
  submitted_at: TimestampSchema.nullish(),
  state: z.string(),
  user: UserSchema,
});
const InlineCommentSchema = CommentSchema.extend({
  path: z.string(),
  line: z.number().int().nullish(),
});

export async function fetchGitHubContext(options: {
  token: string;
  link: GitHubContextLink;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<ReadContext> {
  const { link } = options;
  const base = `https://api.github.com/repos/${encodeURIComponent(link.owner)}/${encodeURIComponent(link.repo)}`;
  const read = async <T>(suffix: string, schema: z.ZodType<T>): Promise<T> => {
    const payload = await readContextJson({
      provider: "GitHub",
      url: `${base}/${suffix}`,
      authorization: `Bearer ${options.token}`,
      headers: {
        accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "Amble-context-reader",
      },
      rateLimitOnForbidden: true,
      fetchImpl: options.fetchImpl,
      signal: options.signal,
    });
    const parsed = schema.safeParse(payload);
    if (!parsed.success)
      throw new ContextReadError(
        "invalid_response",
        "GitHub returned an unexpected context response.",
      );
    return parsed.data;
  };
  const isPull = link.kind === "pull";
  const subject = await read(`${isPull ? "pulls" : "issues"}/${link.number}`, SubjectSchema);
  assertMatchingSubject(subject, link);
  // One extra item proves a page exceeds the excerpt without following server-supplied URLs.
  const limit = isPull ? 16 : 49;
  const comments = await read(
    `issues/${link.number}/comments?per_page=${limit + 1}`,
    z.array(CommentSchema).max(limit + 1),
  );
  const entries: ContextEntry[] = [
    {
      id: `#${link.number}`,
      author: subject.user?.login ?? "Deleted user",
      timestamp: subject.created_at,
      text: subject.body ?? "[No description]",
    },
    ...comments.slice(0, limit).map((comment) => ({
      id: `issuecomment-${comment.id}`,
      author: comment.user?.login ?? "Deleted user",
      timestamp: comment.created_at,
      text: comment.body,
    })),
  ];
  let truncated = comments.length > limit;
  if (isPull) {
    const reviews = await read(
      `pulls/${link.number}/reviews?per_page=17`,
      z.array(ReviewSchema).max(17),
    );
    const inline = await read(
      `pulls/${link.number}/comments?per_page=17&sort=created&direction=asc`,
      z.array(InlineCommentSchema).max(17),
    );
    truncated ||= reviews.length > 16 || inline.length > 16;
    for (const review of reviews.slice(0, 16)) {
      // Pending reviews have no submission time and are not published discussion.
      if (!review.submitted_at || review.state === "PENDING") continue;
      entries.push({
        id: `pullrequestreview-${review.id}`,
        author: review.user?.login ?? "Deleted user",
        timestamp: review.submitted_at,
        text: `Review: ${review.state}\n${review.body}`,
      });
    }
    for (const comment of inline.slice(0, 16)) {
      entries.push({
        id: `discussion_r${comment.id}`,
        author: comment.user?.login ?? "Deleted user",
        timestamp: comment.created_at,
        text: `File: ${comment.path}${comment.line == null ? " (outdated or file-level comment)" : `:${comment.line}`}\n${comment.body}`,
      });
    }
  }
  return formatReadContext({
    title: `GitHub ${link.owner}/${link.repo} #${link.number}: ${subject.title}`,
    notice: isPull
      ? "Pull request description and the first 16 conversation comments, reviews and inline comments from each list. Comment links resolve the pull request; the linked comment may be outside this excerpt. Diffs, files and attachments are not downloaded."
      : "Issue description and the first 49 conversation comments. Comment links resolve the issue; the linked comment may be outside this excerpt. Attachments are not downloaded.",
    entries,
    truncated,
  });
}

function assertMatchingSubject(
  subject: z.infer<typeof SubjectSchema>,
  link: GitHubContextLink,
): void {
  const canonical = parseGitHubContextLink(subject.html_url);
  if (
    !canonical ||
    canonical.owner.toLowerCase() !== link.owner.toLowerCase() ||
    canonical.repo.toLowerCase() !== link.repo.toLowerCase() ||
    canonical.number !== link.number ||
    subject.number !== link.number ||
    canonical.kind !== link.kind
  ) {
    throw new ContextReadError(
      "not_found",
      "GitHub could not match the response to that repository and discussion. Copy its current link and try again.",
    );
  }
}
