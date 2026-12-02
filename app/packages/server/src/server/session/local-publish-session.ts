import {
  LocalPublishCodeSchema,
  LOCAL_PUBLISH_CODES,
  localPublishMessage,
  type LocalPublishRequest,
} from "@getpaseo/protocol/local-publish";
import type { LocalPublishManager } from "../../features/store-publishing/local-publish/index.js";
import type { SessionOutboundMessage } from "../messages.js";

/** Session composition owns admission; the daemon-scoped feature owns execution. */
export class LocalPublishSession {
  constructor(
    private readonly options: {
      service?: Pick<LocalPublishManager, "manage">;
      canManage(): boolean;
      emit(message: SessionOutboundMessage): void;
    },
  ) {}

  async handle(request: LocalPublishRequest): Promise<void> {
    const assertAuthorized = () => {
      if (!this.options.canManage()) {
        throw Object.assign(new Error(localPublishMessage(LOCAL_PUBLISH_CODES.SCOPE_DENIED)), {
          code: LOCAL_PUBLISH_CODES.SCOPE_DENIED,
        });
      }
    };
    try {
      assertAuthorized();
      if (!this.options.service)
        throw Object.assign(new Error(localPublishMessage(LOCAL_PUBLISH_CODES.UNAVAILABLE)), {
          code: LOCAL_PUBLISH_CODES.UNAVAILABLE,
        });
      const { type: _type, requestId, ...input } = request;
      const result = await this.options.service.manage(input, { assertAuthorized });
      assertAuthorized();
      this.options.emit({
        type: "publish.local.response",
        payload: {
          ...result,
          requestId,
          workspaceId: input.workspaceId,
          operation: input.operation,
        },
      });
    } catch (error) {
      const parsed = LocalPublishCodeSchema.safeParse(
        error && typeof error === "object" && "code" in error ? error.code : undefined,
      );
      const code = parsed.success ? parsed.data : LOCAL_PUBLISH_CODES.UNAVAILABLE;
      this.options.emit({
        type: "rpc_error",
        payload: {
          requestId: request.requestId,
          requestType: request.type,
          code,
          error: localPublishMessage(code),
        },
      });
    }
  }
}
