export async function boundedResponse(
  response: Response,
  check: () => void,
  budget: { bytes: number },
): Promise<Response> {
  if ([401, 403].includes(response.status)) {
    await response.body?.cancel();
    throw new Error("SONG_CONNECTIONS_AUTHENTICATION");
  }
  if ([202, 204, 405].includes(response.status)) {
    await response.body?.cancel();
    return new Response(null, { status: response.status, headers: response.headers });
  }
  if (!response.ok || response.headers.get("content-type")?.includes("text/event-stream")) {
    await response.body?.cancel();
    throw new Error("SONG_CONNECTIONS_UNKNOWN");
  }
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader?.read();
      check();
      if (!part || part.done) break;
      size += part.value.byteLength;
      budget.bytes += part.value.byteLength;
      if (size > 256 * 1024 || budget.bytes > 512 * 1024) throw new Error("SONG_CONNECTIONS_LIMIT");
      chunks.push(part.value);
    }
  } finally {
    await reader?.cancel();
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return new Response(body, { status: response.status, headers: response.headers });
}
