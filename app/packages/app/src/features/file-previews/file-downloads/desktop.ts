import { z } from "zod";
import type { DownloadSink } from "./transfer";
import { DownloadFailure } from "./failure";

type DesktopDownloadPort = (request: unknown) => Promise<unknown>;
export async function prepareDesktopDownload(port: DesktopDownloadPort, fileName: string) {
  const id = await port({ action: "prepare", fileName });
  if (id === null) throw new Error("DOWNLOAD_CANCELLED");
  if (typeof id !== "string") throw new Error("DOWNLOAD_SAVE_FAILED");
  const sink: DownloadSink = {
    async write(bytes, offset) {
      await port({ action: "write", id, bytes, offset });
    },
    async finish(size, sha256) {
      await port({ action: "finish", id, size, sha256 });
    },
    async abort() {
      await port({ action: "cancel", id });
    },
  };
  return { id, sink };
}

const Status = z.object({
  status: z.enum(["saving", "complete", "cancelled", "error"]),
  bytes: z.number().nonnegative(),
  total: z.number().nonnegative(),
  code: z.string().max(64).optional(),
  detail: z.string().max(300).optional(),
});
export async function legacyDesktopDownload(input: {
  port: DesktopDownloadPort;
  id: string;
  url: string;
  authorization: string | null;
  signal: AbortSignal;
  progress(bytes: number, total: number): void;
}) {
  const cancel = () => {
    void input.port({ action: "cancel", id: input.id }).catch(() => undefined);
  };
  input.signal.addEventListener("abort", cancel, { once: true });
  try {
    input.signal.throwIfAborted();
    await input.port({
      action: "legacy",
      id: input.id,
      url: input.url,
      authorization: input.authorization,
    });
    for (;;) {
      const state = Status.parse(await input.port({ action: "status", id: input.id }));
      input.progress(state.bytes, state.total);
      if (state.status === "complete") return;
      if (state.status === "cancelled") throw new Error("DOWNLOAD_CANCELLED");
      if (state.status === "error")
        throw new DownloadFailure(state.code ?? "DOWNLOAD_HTTP_FAILED", state.detail);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  } finally {
    input.signal.removeEventListener("abort", cancel);
  }
}
