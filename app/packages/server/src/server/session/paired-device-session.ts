import type { z } from "zod";
import type { PairedDeviceRequestSchema } from "@getpaseo/protocol/paired-devices";
import type { PairedDeviceManagement } from "../../features/pairing/paired-device-management/index.js";
import type { SessionOutboundMessage } from "../messages.js";

export class PairedDeviceSession {
  constructor(
    private readonly options: {
      service?: PairedDeviceManagement;
      canManage(): boolean;
      principalId?: string;
      emit(message: SessionOutboundMessage): void;
    },
  ) {}
  async handle(input: z.infer<typeof PairedDeviceRequestSchema>): Promise<void> {
    const assertAuthorized = () => {
      if (!this.options.canManage()) throw new Error("OWNER_CREDENTIAL_DENIED");
    };
    try {
      assertAuthorized();
      if (!this.options.service) throw new Error("OWNER_CONNECTION_UNAVAILABLE");
      const result = await this.options.service.execute(input.operation, assertAuthorized);
      assertAuthorized();
      if (result.action === "state")
        result.value.principals = result.value.principals.map((principal) => ({
          ...principal,
          self: principal.id === this.options.principalId,
        }));
      this.options.emit({
        type: "paired.devices.response",
        payload: { requestId: input.requestId, result },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      const code = [
        "OWNER_CREDENTIAL_DENIED",
        "OWNER_LAN_DENIED",
        "OWNER_OVERLAY_DENIED",
        "PREVIEW_ACCESS_DENIED",
        "PREVIEW_TARGET_DENIED",
        "DEVELOPER_PROJECT_DENIED",
        "DEVELOPER_ACCESS_DENIED",
        "WAKE_SETTING_FAILED",
      ].includes(message)
        ? message
        : "OWNER_CONNECTION_UNAVAILABLE";
      this.options.emit({
        type: "rpc_error",
        payload: {
          requestId: input.requestId,
          requestType: input.type,
          code,
          error: `Could not read or change paired-device settings. (${code})`,
        },
      });
    }
  }
}
