import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "vitest";
import { transform } from "esbuild";
import { copyAgentMcpAssets } from "./copy-agent-mcp-assets.mjs";

test("normal producer copies the exact bridge beside the compiled config factory", async () => {
  const packageRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
  const fixture = await mkdtemp(path.join(packageRoot, ".mcp-package-test-"));
  try {
    const feature = "features/agent-tools/agent-mcp-transport";
    const source = path.join(fixture, "src", feature);
    const target = path.join(fixture, "dist/server", feature);
    await mkdir(source, { recursive: true });
    await mkdir(target, { recursive: true });
    const bytes = await readFile(path.join(packageRoot, "src", feature, "agent-mcp-socket.mjs"));
    await writeFile(path.join(source, "agent-mcp-socket.mjs"), bytes);
    await writeFile(path.join(target, "unrelated.txt"), "preserve");
    copyAgentMcpAssets(fixture);
    assert.deepEqual(await readFile(path.join(target, "agent-mcp-socket.mjs")), bytes);
    assert.equal(await readFile(path.join(target, "unrelated.txt"), "utf8"), "preserve");
    const built = await transform(
      await readFile(path.join(packageRoot, "src", feature, "index.ts"), "utf8"),
      { loader: "ts", format: "esm", target: "node24" },
    );
    await writeFile(path.join(target, "index.mjs"), built.code);
    const { createAgentMcpSocketConfig } = await import(
      pathToFileURL(path.join(target, "index.mjs"))
    );
    const config = createAgentMcpSocketConfig({
      socketPath: "private-pipe",
      agentId: "caller",
      capability: "derived-only",
    });
    assert.equal(config.args[0], path.join(target, "agent-mcp-socket.mjs"));
    assert.equal(config.env.AMBLE_AGENT_MCP_CAPABILITY, "derived-only");
  } finally {
    assert.equal(path.dirname(path.resolve(fixture)), packageRoot);
    await rm(fixture, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
});
