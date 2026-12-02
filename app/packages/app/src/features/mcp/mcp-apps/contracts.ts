/** Parent composition adapts authenticated optional RPCs to this narrow interface. */
import type { McpAppDeclaration, McpAppDocument } from "@getpaseo/protocol/mcp-apps";
export type { McpAppDeclaration, McpAppDocument } from "@getpaseo/protocol/mcp-apps";
export interface McpAppsClient {
  list(serverName: string, signal?: AbortSignal): Promise<McpAppDeclaration[]>;
  read(
    serverName: string,
    toolName: string,
    resourceUri: string,
    signal?: AbortSignal,
  ): Promise<McpAppDocument>;
}
