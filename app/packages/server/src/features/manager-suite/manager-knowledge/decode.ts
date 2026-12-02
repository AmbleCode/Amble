import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { z } from "zod";
import { ManagerKnowledgeError, type ManagerExtractedPassages } from "./contracts.js";
import { MANAGER_KNOWLEDGE_LIMITS } from "./formats.js";
import { MANAGER_DECODE_WORKER } from "./decode-worker.js";

const Result = z.discriminatedUnion("ok", [
  z
    .object({
      ok: z.literal(true),
      limited: z.boolean(),
      passages: z
        .array(
          z.object({ locator: z.string().min(1).max(512), text: z.string().max(1200) }).strict(),
        )
        .max(30),
    })
    .strict(),
  z.object({ ok: z.literal(false), code: z.string().max(100) }).strict(),
]);

/** One bounded decoder job. It owns its timer, signal subscription and worker disposal. */
export async function decodeManagerDocument(
  input: Uint8Array,
  filename: string,
  format: string,
  signal: AbortSignal,
): Promise<ManagerExtractedPassages> {
  if (signal.aborted) throw new ManagerKnowledgeError("stale");
  const require = createRequire(import.meta.url);
  const entries = Object.fromEntries(
    ["office", "spreadsheet", "apple", "pdf"].map((kind) => [
      kind,
      pathToFileURL(require.resolve(`@getpaseo/document-readers/${kind}`)).href,
    ]),
  );
  const bytes = Uint8Array.from(input);
  const worker = new Worker(MANAGER_DECODE_WORKER, {
    eval: true,
    workerData: { bytes, filename, format, entries },
    transferList: [bytes.buffer],
    resourceLimits: { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 },
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  try {
    const payload = await new Promise<unknown>((resolve, reject) => {
      cancel = () => reject(new ManagerKnowledgeError("stale"));
      signal.addEventListener("abort", cancel, { once: true });
      if (signal.aborted) cancel();
      timer = setTimeout(
        () => reject(new ManagerKnowledgeError("unsupported")),
        MANAGER_KNOWLEDGE_LIMITS.decodeMilliseconds,
      );
      worker.once("message", resolve);
      worker.once("error", () => reject(new ManagerKnowledgeError("failed")));
      worker.once("exit", () => reject(new ManagerKnowledgeError("failed")));
    });
    if (signal.aborted) throw new ManagerKnowledgeError("stale");
    const parsed = Result.safeParse(payload);
    if (!parsed.success) throw new ManagerKnowledgeError("failed");
    if (!parsed.data.ok)
      throw new ManagerKnowledgeError(
        /(?:ENCRYPTED|UNSUPPORTED|LIMIT|TOO_LARGE)$/.test(parsed.data.code)
          ? "unsupported"
          : "failed",
      );
    return { passages: parsed.data.passages, limited: parsed.data.limited };
  } finally {
    if (timer) clearTimeout(timer);
    if (cancel) signal.removeEventListener("abort", cancel);
    await worker.terminate();
    worker.removeAllListeners();
  }
}
