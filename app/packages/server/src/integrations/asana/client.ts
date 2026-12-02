import { z } from "zod";
import {
  ContextReadError,
  formatReadContext,
  readContextJson,
  type ReadContext,
} from "../context-reader/index.js";
import type { AsanaTaskLink } from "./links.js";

const UNKNOWN_TIMESTAMP = "1970-01-01T00:00:00.000Z";
const TimestampSchema = z.string().datetime({ offset: true });
const TaskSchema = z.object({
  data: z.object({
    gid: z.string(),
    name: z.string(),
    notes: z.string().optional(),
    created_at: TimestampSchema.nullish(),
    assignee: z.object({ name: z.string().nullish() }).nullish(),
    projects: z.array(z.object({ gid: z.string(), name: z.string().nullish() })).optional(),
  }),
});
const StoriesSchema = z.object({
  data: z
    .array(
      z.object({
        gid: z.string(),
        type: z.string(),
        text: z.string().nullish(),
        created_at: TimestampSchema.nullish(),
        created_by: z.object({ name: z.string().nullish() }).nullish(),
      }),
    )
    .max(50),
});

/** Asana REST, using a personal access token as a Bearer credential. */
export async function fetchAsanaContext(options: {
  token: string;
  link: AsanaTaskLink;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<ReadContext> {
  const { link } = options;
  const read = async <T>(path: string, schema: z.ZodType<T>): Promise<T> => {
    const payload = await readContextJson({
      provider: "Asana",
      url: `https://app.asana.com/api/1.0${path}`,
      authorization: `Bearer ${options.token}`,
      fetchImpl: options.fetchImpl,
      signal: options.signal,
    });
    const parsed = schema.safeParse(payload);
    if (!parsed.success)
      throw new ContextReadError("invalid_response", "Asana returned an unexpected response.");
    return parsed.data;
  };
  const task = await read(
    `/tasks/${encodeURIComponent(link.taskId)}?opt_fields=name,notes,created_at,assignee.name,projects.name`,
    TaskSchema,
  );
  if (task.data.gid !== link.taskId) {
    throw new ContextReadError("invalid_response", "Asana returned a different task.");
  }
  if (
    link.projectId &&
    !(task.data.projects ?? []).some((project) => project.gid === link.projectId)
  ) {
    throw new ContextReadError(
      "not_found",
      "Asana could not match that task to the linked project. Check the link and the token's access.",
    );
  }
  const stories = await read(
    `/tasks/${encodeURIComponent(link.taskId)}/stories?opt_fields=text,created_at,created_by.name,type&limit=50`,
    StoriesSchema,
  );
  const comments = stories.data.filter((story) => story.type === "comment");
  return formatReadContext({
    title: `Asana: ${task.data.name}`,
    notice:
      "Task description and up to 50 comments in creation order. Comment links resolve the task; the linked comment may be outside this excerpt. Subtasks, attachments and custom fields are not fetched.",
    entries: [
      {
        id: link.taskId,
        author: task.data.assignee?.name ?? "Task description",
        timestamp: task.data.created_at ?? UNKNOWN_TIMESTAMP,
        text: task.data.notes || "[No description]",
      },
      ...comments.map((comment) => ({
        id: `story-${comment.gid}`,
        author: comment.created_by?.name ?? "Deleted user",
        timestamp: comment.created_at ?? UNKNOWN_TIMESTAMP,
        text: comment.text || "[No text]",
      })),
    ],
    truncated: stories.data.length >= 50,
  });
}
