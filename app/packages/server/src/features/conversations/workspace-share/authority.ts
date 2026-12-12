// What the agent manager asks the share feature. Types only: the manager must not depend on it.
export interface WorkspaceShareAuthority {
  /** True while a collaborator can message the chat, or a message of theirs is still running. */
  isShared(agentId: string): boolean;
  /** True while a teammate's message is running or waiting to run in the chat. */
  isGuestTurn(agentId: string): boolean;
}
