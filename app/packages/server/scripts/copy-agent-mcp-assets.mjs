import { copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function copyAgentMcpAssets(
  packageRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url))),
) {
  const target = path.join(packageRoot, "dist/server/features/agent-tools/agent-mcp-transport");
  mkdirSync(target, { recursive: true });
  copyFileSync(
    path.join(packageRoot, "src/features/agent-tools/agent-mcp-transport/agent-mcp-socket.mjs"),
    path.join(target, "agent-mcp-socket.mjs"),
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  copyAgentMcpAssets();
