import { isAbsolute, relative, resolve } from "node:path";

export interface CreatedAgentDirectoryInput {
  /** The directory the host just allocated for the new workspace. */
  workspaceDirectory: string;
  /** The workspace source the request named; the created workspace's own root for a chat. */
  sourceCwd: string;
  /**
   * The directory the caller asked for. A caller with no directory of its own — a chat
   * workspace, whose directory this host allocates — leaves this empty.
   */
  requestedCwd: string;
}

/**
 * The directory a create request's initial agent runs in, rebased onto the created
 * workspace.
 *
 * An empty request is the host-allocated case and resolves to the workspace root, so a
 * chat workspace never has to invent a caller directory and no ambient working directory
 * can take its place. Any other request must already sit inside the workspace source:
 * the relative path is what survives, and parent traversal never does.
 */
export function resolveCreatedAgentDirectory(input: CreatedAgentDirectoryInput): string {
  if (input.requestedCwd.trim().length === 0) {
    return input.workspaceDirectory;
  }
  const relativeCwd = relative(resolve(input.sourceCwd), resolve(input.requestedCwd));
  if (relativeCwd === ".." || relativeCwd.startsWith("..\\") || relativeCwd.startsWith("../")) {
    throw new Error("Agent directory must be inside the workspace source");
  }
  if (isAbsolute(relativeCwd)) {
    throw new Error("Agent directory must be inside the workspace source");
  }
  return resolve(input.workspaceDirectory, relativeCwd);
}
