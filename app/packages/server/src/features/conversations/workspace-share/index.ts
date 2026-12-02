// Sharing one chat through a link (ADR-0357, ADR-0385). See README.md.
// The bootstrap takes the host adapter from `host/index.ts`: it depends on the agent manager.
export type { WorkspaceShareAuthority } from "./authority.js";
export { createShareStore } from "./store.js";
export { createWorkspaceShareService } from "./service.js";
export type { WorkspaceShareHost, WorkspaceShareService } from "./service.js";
export { createWorkspaceShareDoor } from "./door.js";
export type { WorkspaceShareDoor } from "./door.js";
export { createWorkspaceShareSessionHandler } from "./session.js";
export type { WorkspaceShareRequest } from "./session.js";
export { CODES as WORKSPACE_SHARE_CODES, WorkspaceShareError } from "./error.js";
export { ownerDecisionFor } from "./owner-answer.js";
