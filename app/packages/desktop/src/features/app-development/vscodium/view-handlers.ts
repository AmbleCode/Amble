import path from "node:path";
import { z } from "zod";
import type { IdeViewRuntime, IdeViewSession } from "./view.js";

const viewRequest = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("get") }),
  z.strictObject({ action: z.literal("stop") }),
  z.strictObject({
    action: z.literal("open"),
    folder: z.string().trim().min(1).max(4096),
    filePath: z.string().trim().min(1).max(4096).optional(),
    lineStart: z.number().int().positive().optional(),
    columnStart: z.number().int().positive().optional(),
  }),
]);

export type IdeViewSnapshot =
  | { installed: boolean; running: false; code?: string }
  | ({ installed: true; running: true } & IdeViewSession);

export interface IdeViewHandlerDeps {
  runtime: IdeViewRuntime;
  inspect(): Promise<{ state: "missing" | "invalid" | "verified"; executable?: string }>;
}

function unavailable(result: Awaited<ReturnType<IdeViewHandlerDeps["inspect"]>>) {
  return {
    installed: result.state === "verified",
    running: false as const,
    ...(result.state === "invalid" ? { code: "TOOL_RUNTIME_CORRUPT" } : {}),
  };
}

/** Trusted-renderer IPC for the embedded IDE. It never installs or opens a window. */
export function createIdeViewHandler<E>(
  deps: IdeViewHandlerDeps,
  trusted: (event: E) => boolean,
) {
  return async (event: E, input: unknown): Promise<IdeViewSnapshot> => {
    if (!trusted(event)) throw new Error("PREVIEW_IPC_DENIED");
    const parsed = viewRequest.safeParse(input);
    if (!parsed.success) throw new Error("TOOL_RUNTIME_SOURCE");
    const request = parsed.data;
    if (request.action === "get") {
      const session = deps.runtime.session;
      if (session) return { installed: true, running: true, ...session };
      return unavailable(await deps.inspect());
    }
    if (request.action === "stop") {
      await deps.runtime.stop();
      return unavailable(await deps.inspect());
    }
    if (!path.isAbsolute(request.folder)) throw new Error("TOOL_RUNTIME_SOURCE");
    if (request.filePath && !path.isAbsolute(request.filePath))
      throw new Error("TOOL_RUNTIME_SOURCE");
    const result = await deps.inspect();
    if (result.state !== "verified" || !result.executable) return unavailable(result);
    try {
      const session = await deps.runtime.open(
        result.executable,
        request.folder,
        request.filePath
          ? {
              path: request.filePath,
              ...(request.lineStart ? { lineStart: request.lineStart } : {}),
              ...(request.lineStart && request.columnStart
                ? { columnStart: request.columnStart }
                : {}),
            }
          : undefined,
      );
      return { installed: true, running: true, ...session };
    } catch {
      return { installed: true, running: false, code: "TOOL_RUNTIME_SETUP" };
    }
  };
}
