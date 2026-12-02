import type { McpServerConfig } from "@getpaseo/protocol/agent-types";

export interface ToolConnectionLaunch {
  agentId: string;
  provider: string;
  nativeMcpAdapter?: "codex";
  active: boolean;
  supportsMcpServers?: boolean;
  nativeMcpSupported?: boolean;
  known: boolean;
  config?: McpServerConfig;
}
export interface ToolDiagnosticsDependencies {
  allowed(): boolean;
  server(name: string): McpServerConfig | undefined;
  launch?(agentId: string, name: string): ToolConnectionLaunch | undefined;
  native?(agentId: string, name: string): import("./native-types.js").NativeMcpBinding | null;
}
