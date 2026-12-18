import { useEffect, useState } from "react";

export interface QueuedImageClient {
  getQueuedAgentImage(
    agentId: string,
    messageId: string,
    imageIndex: number,
  ): Promise<{ data: string; mimeType: string } | null>;
}

const MAX_CACHED = 30;
const cache = new Map<string, Promise<string[]>>();

/** The host's copies of a message's images as data URIs, fetched one after another. */
export function loadHostImages(input: {
  client: QueuedImageClient;
  serverId: string;
  agentId: string;
  messageId: string;
  count: number;
}): Promise<string[]> {
  const { client, serverId, agentId, messageId, count } = input;
  const key = [serverId, agentId, messageId, count].join("\n");
  const cached = cache.get(key);
  if (cached) return cached;
  const loading = (async () => {
    const uris: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const image = await client.getQueuedAgentImage(agentId, messageId, index);
      if (image) uris.push(`data:${image.mimeType};base64,${image.data}`);
    }
    return uris;
  })();
  cache.set(key, loading);
  // A failed load is tried again the next time the row is shown.
  loading.catch(() => cache.delete(key));
  for (const oldest of cache.keys()) {
    if (cache.size <= MAX_CACHED) break;
    cache.delete(oldest);
  }
  return loading;
}

export function useHostImages(
  client: QueuedImageClient | null,
  target: { serverId: string; agentId: string; messageId: string },
  count: number,
): readonly string[] {
  const { serverId, agentId, messageId } = target;
  const [uris, setUris] = useState<readonly string[]>([]);
  useEffect(() => {
    let current = true;
    setUris([]);
    if (!client || count === 0) return undefined;
    loadHostImages({ client, serverId, agentId, messageId, count })
      .then((loaded) => {
        if (current) setUris(loaded);
        return undefined;
      })
      // The row keeps its attachment count when the image cannot be read.
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [agentId, client, count, messageId, serverId]);
  return uris;
}
