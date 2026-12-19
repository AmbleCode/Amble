import path from "node:path";

interface Workspaces {
  list(options?: { page?: { limit: number; cursor?: string } }): Promise<{
    entries: readonly { workspaceDirectory?: string | null }[];
    pageInfo?: { nextCursor?: string | null; hasMore?: boolean } | null;
  }>;
}

async function isWorkspaceDirectory(workspaces: Workspaces, directory: string): Promise<boolean> {
  const wanted = path.resolve(directory);
  let cursor: string | undefined;
  do {
    const result = await workspaces.list({ page: { limit: 200, ...(cursor ? { cursor } : {}) } });
    if (
      result.entries.some(
        (entry) => entry.workspaceDirectory && path.resolve(entry.workspaceDirectory) === wanted,
      )
    )
      return true;
    cursor = result.pageInfo?.hasMore ? (result.pageInfo.nextCursor ?? undefined) : undefined;
  } while (cursor);
  return false;
}

/** The client names the folder to run git in; accept only a folder that is an Amble workspace. */
export function inWorkspace<Input extends { directory: string }, Output>(
  handler: (input: Input) => Promise<Output>,
) {
  return async (input: Input, context: { paseo: { workspaces: Workspaces } }): Promise<Output> => {
    if (!(await isWorkspaceDirectory(context.paseo.workspaces, input.directory)))
      throw new Error("This folder is not an open workspace.");
    return handler(input);
  };
}
