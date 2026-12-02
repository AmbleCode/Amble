import { z } from "zod";
import {
  ContextReadError,
  formatReadContext,
  readContextJson,
  type ReadContext,
} from "../context-reader/index.js";
import { parseLinearIssueLink, type LinearIssueLink } from "./links.js";

// Fields and argument types checked against Linear's published SDK schema.
export const LINEAR_CONTEXT_QUERY = `query AmbleIssueContext($id: String!) {
  issue(id: $id) {
    id identifier title description url createdAt
    creator { name }
    comments(first: 49, orderBy: createdAt) {
      nodes { id body createdAt user { name } }
      pageInfo { hasNextPage }
    }
  }
}`;

const AuthorSchema = z.object({ name: z.string() }).nullable();
const ResponseSchema = z.object({
  data: z.object({
    issue: z
      .object({
        id: z.string(),
        identifier: z.string(),
        title: z.string(),
        description: z.string().nullable(),
        url: z.string(),
        createdAt: z.string().datetime({ offset: true }),
        creator: AuthorSchema,
        comments: z.object({
          nodes: z
            .array(
              z.object({
                id: z.string(),
                body: z.string(),
                createdAt: z.string().datetime({ offset: true }),
                user: AuthorSchema,
              }),
            )
            .max(49),
          pageInfo: z.object({ hasNextPage: z.boolean() }),
        }),
      })
      .nullable(),
  }),
});

export async function fetchLinearContext(options: {
  apiKey: string;
  link: LinearIssueLink;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<ReadContext> {
  const payload = await readContextJson({
    provider: "Linear",
    url: "https://api.linear.app/graphql",
    authorization: options.apiKey,
    allowGraphqlBadRequest: true,
    body: JSON.stringify({
      query: LINEAR_CONTEXT_QUERY,
      variables: { id: options.link.identifier },
    }),
    fetchImpl: options.fetchImpl,
    signal: options.signal,
  });
  // GraphQL can fail or partially succeed with HTTP 200. Never return partial data as complete.
  const envelope = z
    .object({
      errors: z
        .array(
          z.object({
            message: z.string().optional(),
            extensions: z.object({ code: z.string().optional() }).passthrough().optional(),
          }),
        )
        .optional(),
    })
    .safeParse(payload);
  if (!envelope.success)
    throw new ContextReadError("invalid_response", "Linear returned an unexpected response.");
  if (envelope.data.errors?.length) {
    const codes = new Set(
      envelope.data.errors.map((error) => error.extensions?.code?.toUpperCase()),
    );
    if (codes.has("RATELIMITED"))
      throw new ContextReadError(
        "rate_limited",
        "Linear rate-limited this request. Wait before trying again.",
      );
    if (codes.has("AUTHENTICATION_ERROR") || codes.has("UNAUTHENTICATED"))
      throw new ContextReadError(
        "unauthorized",
        "Linear rejected the saved API key. Replace it in Settings → Integrations.",
      );
    if (codes.has("FORBIDDEN"))
      throw new ContextReadError(
        "forbidden",
        "Linear denied access. Check the key's read permissions and team access.",
      );
    // Linear answers a missing issue with HTTP 200 and INPUT_ERROR / "Entity not found: Issue".
    const missingEntity = envelope.data.errors.some(
      (error) =>
        error.extensions?.code?.toUpperCase() === "INPUT_ERROR" &&
        /entity not found/i.test(error.message ?? ""),
    );
    if (codes.has("ENTITY_NOT_FOUND") || missingEntity)
      throw new ContextReadError(
        "not_found",
        "Linear could not find that issue, or it is not accessible.",
      );
    throw new ContextReadError(
      "invalid_response",
      "Linear could not return the complete issue context.",
    );
  }
  const parsed = ResponseSchema.safeParse(payload);
  if (!parsed.success)
    throw new ContextReadError("invalid_response", "Linear returned an unexpected issue response.");
  const issue = parsed.data.data.issue;
  if (!issue || parseLinearIssueLink(issue.url)?.workspace !== options.link.workspace) {
    throw new ContextReadError(
      "not_found",
      "Linear could not match that issue to the linked workspace. Check the link and the API key's workspace.",
    );
  }
  return formatReadContext({
    title: `Linear ${issue.identifier}: ${issue.title}`,
    notice:
      "Issue description and up to 49 recent comments, ordered by creation time. Comment links resolve the issue; a particular comment may be outside this excerpt. Attachments are not downloaded.",
    truncated: issue.comments.pageInfo.hasNextPage,
    entries: [
      {
        id: issue.identifier,
        author: issue.creator?.name ?? "Issue description",
        timestamp: issue.createdAt,
        text: issue.description ?? "[No description]",
      },
      ...issue.comments.nodes.map((comment) => ({
        id: comment.id,
        author: comment.user?.name ?? "Deleted user or integration",
        timestamp: comment.createdAt,
        text: comment.body,
      })),
    ],
  });
}
