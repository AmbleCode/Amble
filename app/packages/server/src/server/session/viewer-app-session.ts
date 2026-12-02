import type { ViewerAppRequest } from "@getpaseo/protocol/viewer-app";
import type { ViewerAppControl } from "../../features/mobile-viewer/client-preview/index.js";
import type { SessionOutboundMessage } from "../messages.js";

export class ViewerAppSession {
  constructor(
    private readonly options: {
      service?: ViewerAppControl;
      canUse(workspaceId: string): Promise<boolean>;
      emit(message: SessionOutboundMessage): void;
    },
  ) {}
  async handle(input: ViewerAppRequest): Promise<void> {
    const assertAuthorized = async () => {
      if (!(await this.options.canUse(input.workspaceId))) throw new Error("PREVIEW_ACCESS_DENIED");
    };
    try {
      await assertAuthorized();
      if (!this.options.service) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
      const payload = await this.options.service.handle(input, assertAuthorized);
      await assertAuthorized();
      this.options.emit({ type: "preview.viewer-app.response", payload });
    } catch (error) {
      const code =
        error instanceof Error &&
        ["PREVIEW_ACCESS_DENIED", "PREVIEW_TARGET_DENIED"].includes(error.message)
          ? error.message
          : "PREVIEW_ACCESS_UNAVAILABLE";
      this.options.emit({
        type: "rpc_error",
        payload: {
          requestId: input.requestId,
          requestType: input.type,
          code,
          error: `Couldn't read or change the app for viewers. (${code})`,
        },
      });
    }
  }
}
