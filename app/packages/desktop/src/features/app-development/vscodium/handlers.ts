import { z } from "zod";
import type { IdeController } from "./controller.js";

const request = z.strictObject({
  action: z.enum(["get", "install", "cancel", "open", "stop", "remove"]),
});

export function createIdeHandler<E>(controller: IdeController, trusted: (event: E) => boolean) {
  return (event: E, input: unknown) => {
    if (!trusted(event)) throw new Error("PREVIEW_IPC_DENIED");
    const parsed = request.safeParse(input);
    if (!parsed.success) throw new Error("TOOL_RUNTIME_SOURCE");
    return controller.request(parsed.data.action);
  };
}
