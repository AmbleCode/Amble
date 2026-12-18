import type { PreviewAccessRequest } from "@getpaseo/protocol/preview-access";
import {
  isSharedItemTarget,
  type PreviewAccessManagement,
} from "../../features/mobile-viewer/client-preview/index.js";
import type { SessionOutboundMessage } from "../messages.js";

export class PreviewAccessSession {
  constructor(
    private readonly options: {
      service?: PreviewAccessManagement;
      canManage(): boolean;
      canShare?(): boolean;
      emit(message: SessionOutboundMessage): void;
    },
  ) {}

  async handle(input: PreviewAccessRequest): Promise<void> {
    const assertAuthorized = () => {
      const canManage = this.options.canManage();
      const canShare = this.options.canShare?.() ?? canManage;
      const allowed =
        input.type === "preview.access.revoke.request" ||
        input.type === "preview.access.content.request"
          ? canManage
          : canShare || (input.type === "preview.access.state.request" && canManage);
      if (!allowed) throw new Error("PREVIEW_ACCESS_DENIED");
      // Sharing a desktop stream or a single item such as a video is the owner's alone.
      if (
        input.type === "preview.access.approve.request" &&
        (input.streamScope || isSharedItemTarget(input)) &&
        !canManage
      )
        throw new Error("PREVIEW_ACCESS_DENIED");
    };
    try {
      assertAuthorized();
      const service = this.options.service;
      if (!service) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
      switch (input.type) {
        case "preview.access.state.request": {
          let state = await service.state(assertAuthorized);
          assertAuthorized();
          if (!this.options.canManage())
            state = { ...state, devices: [], nativeTargets: [], streamSources: [] };
          this.options.emit({
            type: "preview.access.state.response",
            payload: { requestId: input.requestId, state },
          });
          break;
        }
        case "preview.access.content.request": {
          const items = await service.content(input.workspaceId, assertAuthorized);
          assertAuthorized();
          this.options.emit({
            type: "preview.access.content.response",
            payload: { requestId: input.requestId, items },
          });
          break;
        }
        case "preview.access.approve.request": {
          const invitation = await service.approve(
            {
              workspaceId: input.workspaceId,
              scriptName: input.scriptName,
              label: input.label,
              ...(input.streamScope ? { streamScope: input.streamScope } : {}),
            },
            assertAuthorized,
          );
          assertAuthorized();
          this.options.emit({
            type: "preview.access.approve.response",
            payload: { requestId: input.requestId, ...invitation },
          });
          break;
        }
        case "preview.access.revoke.request": {
          const result = service.revoke({ deviceId: input.deviceId }, assertAuthorized);
          assertAuthorized();
          this.options.emit({
            type: "preview.access.revoke.response",
            payload: { requestId: input.requestId, ...result },
          });
          break;
        }
      }
    } catch (error) {
      const code =
        error instanceof Error &&
        (["PREVIEW_ACCESS_DENIED", "PREVIEW_TARGET_DENIED"].includes(error.message) ||
          (input.type === "preview.access.approve.request" &&
            error.message === "WEB_ACCESS_UNAVAILABLE"))
          ? error.message
          : "PREVIEW_ACCESS_UNAVAILABLE";
      this.options.emit({
        type: "rpc_error",
        payload: {
          requestId: input.requestId,
          requestType: input.type,
          code,
          error: `Couldn't read or change app-only access. (${code})`,
        },
      });
    }
  }
}
