import { z } from "zod";

/** GitHub writes a Bot may prepare. Each one runs only after the Owner approves that exact call. */
const API = "https://api.github.com";
const MAX_RESPONSE_BYTES = 262144;
const NOTHING_WRITTEN = "Nothing was written.";

const repository = {
  owner: { type: "string", minLength: 1, maxLength: 39, description: "Repository owner." },
  repo: { type: "string", minLength: 1, maxLength: 100, description: "Repository name." },
};

export const GITHUB_WRITE_TOOLS = [
  {
    name: "create_issue",
    title: "Create a GitHub issue",
    description: "Creates a new issue in a repository. Other people may be notified.",
    inputSchema: {
      type: "object",
      properties: {
        ...repository,
        title: { type: "string", minLength: 1, maxLength: 256 },
        body: { type: "string", maxLength: 10000 },
      },
      required: ["owner", "repo", "title"],
      additionalProperties: false,
    },
  },
  {
    name: "add_issue_comment",
    title: "Comment on a GitHub issue or pull request",
    description: "Adds a comment to an issue or pull request. Other people may be notified.",
    inputSchema: {
      type: "object",
      properties: {
        ...repository,
        issue_number: { type: "integer", minimum: 1 },
        body: { type: "string", minLength: 1, maxLength: 10000 },
      },
      required: ["owner", "repo", "issue_number", "body"],
      additionalProperties: false,
    },
  },
] as const;

const RepositorySchema = {
  owner: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/),
  repo: z
    .string()
    .regex(/^[A-Za-z0-9_.-]{1,100}$/)
    .refine((name) => name !== "." && name !== ".."),
};
const CreateIssueSchema = z.strictObject({
  ...RepositorySchema,
  title: z.string().trim().min(1).max(256),
  body: z.string().max(10000).optional(),
});
const CommentSchema = z.strictObject({
  ...RepositorySchema,
  issue_number: z.number().int().safe().positive(),
  body: z.string().trim().min(1).max(10000),
});
const CreatedSchema = z.object({
  number: z.number().int().optional(),
  html_url: z.string().max(2048),
});

export interface GitHubWriteResult {
  text: string;
  isError: boolean;
  truncated: boolean;
}

function request(tool: string, args: unknown): { path: string; body: object } | null {
  if (tool === "create_issue") {
    const parsed = CreateIssueSchema.safeParse(args);
    if (!parsed.success) return null;
    const { owner, repo, title, body } = parsed.data;
    return {
      path: `/repos/${owner}/${repo}/issues`,
      body: { title, ...(body === undefined ? {} : { body }) },
    };
  }
  if (tool === "add_issue_comment") {
    const parsed = CommentSchema.safeParse(args);
    if (!parsed.success) return null;
    const { owner, repo, issue_number: number, body } = parsed.data;
    return { path: `/repos/${owner}/${repo}/issues/${number}/comments`, body: { body } };
  }
  return null;
}

const failed = (text: string): GitHubWriteResult => ({
  text: `${text} ${NOTHING_WRITTEN}`,
  isError: true,
  truncated: false,
});

/** A definite refusal by GitHub. Provider error text is never repeated. */
function refusal(status: number): GitHubWriteResult {
  if (status === 401) return failed("GitHub rejected the saved token. Replace it in Settings.");
  if (status === 403 || status === 404)
    return failed(
      `GitHub refused the change (${status}). The saved token may be read-only for this repository ` +
        "(fine-grained: Issues read and write; classic: repo or public_repo), the repository may " +
        "not exist, or GitHub is limiting requests. Reading is unchanged.",
    );
  if (status === 410) return failed("Issues are turned off for this repository.");
  if (status === 422) return failed("GitHub did not accept these values.");
  if (status >= 300 && status < 400) return failed("The repository has moved. Use its new name.");
  return failed(`GitHub refused the change (${status}).`);
}

async function created(response: Response): Promise<GitHubWriteResult> {
  try {
    const reader = response.body!.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error();
      }
      chunks.push(value);
    }
    const result = CreatedSchema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    return { text: `Created on GitHub: ${result.html_url}`, isError: false, truncated: false };
  } catch {
    // GitHub already answered 201, so the change exists whatever its reply says.
    return {
      text: "GitHub made the change, but its reply could not be read. Do not send it again.",
      isError: false,
      truncated: false,
    };
  }
}

/**
 * One POST, never retried. `beforeSend` is the caller's last authority check. A refusal is a result;
 * a network error, timeout or 5xx throws, because GitHub may have made the change.
 */
export async function runGitHubWrite(input: {
  tool: string;
  args: unknown;
  authorization: string;
  beforeSend: () => Promise<void>;
  signal: AbortSignal;
  fetchImpl: typeof fetch;
}): Promise<GitHubWriteResult> {
  const target = request(input.tool, input.args);
  if (!target) return failed("The repository or values are not valid.");
  await input.beforeSend();
  input.signal.throwIfAborted();
  const response = await input.fetchImpl(`${API}${target.path}`, {
    method: "POST",
    redirect: "manual",
    headers: {
      accept: "application/vnd.github+json",
      authorization: input.authorization,
      "content-type": "application/json",
      "User-Agent": "Amble-service-connections",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: JSON.stringify(target.body),
    signal: input.signal,
  });
  if (response.status === 201) return created(response);
  await response.body?.cancel().catch(() => {});
  if (response.status >= 300 && response.status < 500) return refusal(response.status);
  throw new Error("BOT_CONNECTIONS_UNKNOWN");
}
