export async function loadBrowserVideoSource(
  url: string,
  authHeader: string | null,
  signal: AbortSignal,
): Promise<string> {
  const response = await fetch(url, {
    headers: authHeader ? { Authorization: authHeader } : undefined,
    signal,
  });
  if (!response.ok) throw new Error("Could not load this video.");
  return URL.createObjectURL(await response.blob());
}
