import { z } from "zod";
import {
  ContextReadError,
  formatReadContext,
  readContextJson,
  type ContextEntry,
  type ReadContext,
} from "../context-reader/index.js";
import { parseGitLabDiscussionLink, type GitLabDiscussionLink } from "./links.js";

const TimestampSchema = z.string().datetime({ offset: true });
const AuthorSchema = z.object({ name: z.string() }).nullable();
const DiscussionSchema = z.object({
  iid: z.number().int(),
  title: z.string(),
  description: z.string().nullable(),
  web_url: z.string(),
  created_at: TimestampSchema,
  author: AuthorSchema,
});
const NoteSchema = z.object({
  id: z.number().int(),
  body: z.string(),
  created_at: TimestampSchema,
  system: z.boolean(),
  author: AuthorSchema,
});

/** GitLab REST v4, using a personal access token sent as a Bearer credential. */
export async function fetchGitLabContext(options: {
  token: string;
  link: GitLabDiscussionLink;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<ReadContext> {
  const { link } = options;
  const base = `https://gitlab.com/api/v4/projects/${encodeURIComponent(link.projectPath)}/${link.kind}/${link.iid}`;
  const read = async <T>(suffix: string, schema: z.ZodType<T>): Promise<T> => {
    const payload = await readContextJson({
      provider: "GitLab",
      url: `${base}${suffix}`,
      authorization: `Bearer ${options.token}`,
      fetchImpl: options.fetchImpl,
      signal: options.signal,
    });
    const parsed = schema.safeParse(payload);
    if (!parsed.success)
      throw new ContextReadError("invalid_response", "GitLab returned an unexpected response.");
    return parsed.data;
  };
  const subject = await read("", DiscussionSchema);
  assertMatchingSubject(subject, link);
  // One extra note proves the page exceeds the excerpt without following server-supplied URLs.
  const notes = await read(
    "/notes?sort=asc&order_by=created_at&per_page=50",
    z.array(NoteSchema).max(50),
  );
  const entries: ContextEntry[] = [
    {
      id: `${link.kind}/${link.iid}`,
      author: subject.author?.name ?? "Deleted user",
      timestamp: subject.created_at,
      text: subject.description ?? "[No description]",
    },
    ...notes.map((note) => ({
      id: `note-${note.id}`,
      author: note.author?.name ?? "Deleted user",
      timestamp: note.created_at,
      text: note.system ? `[system] ${note.body}` : note.body,
    })),
  ];
  const isIssue = link.kind === "issues";
  const marker = `${isIssue ? "#" : "!"}${link.iid}`;
  const kindLabel = isIssue ? "Issue" : "Merge request";
  return formatReadContext({
    title: `GitLab ${link.projectPath} ${marker}: ${subject.title}`,
    notice: `${kindLabel} description and up to 50 notes in creation order. A note link resolves the ${isIssue ? "issue" : "merge request"}; a particular note may be outside this excerpt. Diffs and attachments are not downloaded.`,
    entries,
    truncated: notes.length >= 50,
  });
}

function assertMatchingSubject(
  subject: z.infer<typeof DiscussionSchema>,
  link: GitLabDiscussionLink,
): void {
  const canonical = parseGitLabDiscussionLink(subject.web_url);
  if (
    !canonical ||
    canonical.projectPath.toLowerCase() !== link.projectPath.toLowerCase() ||
    canonical.kind !== link.kind ||
    canonical.iid !== link.iid ||
    subject.iid !== link.iid
  ) {
    throw new ContextReadError(
      "not_found",
      "GitLab could not match that issue or merge request. Copy its current link and try again.",
    );
  }
}
