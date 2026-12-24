import type { ManagerPeerErrorCode } from "@amble/protocol/manager-peer";

export class ManagerPeerError extends Error {
  constructor(
    readonly code: ManagerPeerErrorCode,
    cause?: unknown,
  ) {
    super(code, cause === undefined ? undefined : { cause });
    this.name = "ManagerPeerError";
  }
}
