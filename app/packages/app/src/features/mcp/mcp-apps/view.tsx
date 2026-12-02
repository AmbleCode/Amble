import { Text } from "react-native";
import type { McpAppsClient } from "./contracts";
import type { McpAppDocument } from "./contracts";
export function McpAppSandbox(_props: {
  document: McpAppDocument;
  theme?: "light" | "dark";
  toolResult?: unknown;
}) {
  return (
    <Text>
      Interactive MCP Apps are available on desktop and web. Continue with the tool text details on
      this device.
    </Text>
  );
}
export interface McpAppsBrowserProps {
  client: McpAppsClient;
  serverName: string;
  scopeKey: string;
  supported: boolean;
  theme?: "light" | "dark";
}
export function McpAppsBrowser(_props: McpAppsBrowserProps) {
  return (
    <Text>
      Read-only MCP UIs are available on desktop and web. Use conversation text on this device;
      existing native Tools editing remains available.
    </Text>
  );
}
