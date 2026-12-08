import type { ManagerPeerErrorCode } from "@getpaseo/protocol/manager-peer";

export class ManagerPeerError extends Error {
  constructor(
    readonly code: ManagerPeerErrorCode,
    cause?: unknown,
  ) {
    super(code, cause === undefined ? undefined : { cause });
    this.name = "ManagerPeerError";
  }
}
