import type { ManagerPeerErrorCode } from "@getpaseo/protocol/manager-peer";

export class ManagerPeerError extends Error {
  constructor(readonly code: ManagerPeerErrorCode) {
    super(code);
    this.name = "ManagerPeerError";
  }
}
