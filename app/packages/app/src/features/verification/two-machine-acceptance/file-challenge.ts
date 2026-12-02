/** A disposable, single-line marker file proves the selected execution host's file scope. */
export interface FileChallengeClient {
  readFile(
    cwd: string,
    path: string,
    requestId?: string,
    maxBytes?: number,
  ): Promise<{ bytes: Uint8Array }>;
}

export interface FileChallenge {
  relativePath: string;
  expected: string;
}
export const MARKER_FILE_NAME = "amble-acceptance.txt";

export function validMarkerPath(path: string): boolean {
  return path === MARKER_FILE_NAME;
}

export async function prepareFileChallenge(
  client: FileChallengeClient,
  cwd: string,
  relativePath: string,
): Promise<FileChallenge> {
  if (!cwd || !validMarkerPath(relativePath)) throw new Error("MARKER_PATH_INVALID");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let file: { bytes: Uint8Array };
  try {
    file = await Promise.race([
      client.readFile(cwd, relativePath, undefined, 256),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("MARKER_READ_TIMEOUT")), 10_000);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
  const text = new TextDecoder("utf-8", { fatal: true }).decode(file.bytes);
  const line = text.split(/\r?\n/u)[0]?.trim() ?? "";
  if (!/^[a-zA-Z0-9_-]{24,128}$/u.test(line)) throw new Error("MARKER_FILE_INVALID");
  return { relativePath, expected: line };
}
