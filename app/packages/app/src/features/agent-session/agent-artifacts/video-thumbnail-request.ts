import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { DownloadableArtifact } from "./download";
import { isWorkspaceArtifact } from "./projection";

type ThumbnailClient = Pick<DaemonClient, "requestVideoThumbnail">;
const queues = new WeakMap<ThumbnailClient, Promise<unknown>>();

/** Hidden cards retire unsent work. Only one optional poster RPC per connection is active. */
export async function requestVideoThumbnail(
  client: ThumbnailClient,
  artifact: DownloadableArtifact,
  signal: AbortSignal,
): Promise<string | null> {
  const previous = queues.get(client) ?? Promise.resolve();
  const work = previous
    .catch(() => undefined)
    .then(async () => {
      signal.throwIfAborted();
      const target = isWorkspaceArtifact(artifact)
        ? { cwd: artifact.cwd, path: artifact.path }
        : { cwd: "", path: "", uploadPath: artifact.path };
      const response = await client.requestVideoThumbnail(target);
      signal.throwIfAborted();
      if (response.error) throw new Error(response.error);
      return response.thumbnail ?? null;
    });
  queues.set(client, work);
  try {
    return await work;
  } finally {
    if (queues.get(client) === work) queues.delete(client);
  }
}
