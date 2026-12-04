import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

/**
 * The per-run secret behind agent MCP capabilities may be supplied only through the dependency
 * argument of createPaseoDaemon, which tests use. No production file may pass it, and nothing
 * may read it from config, the environment or user input, so a running host always gets a
 * random one.
 */
const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sources(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

test("only the daemon factory and the test host mention the injectable agent MCP secret", () => {
  const mentions = sources(sourceRoot)
    .filter(
      (file) => !file.endsWith('.test.ts') && !file.includes(`${path.sep}test-utils${path.sep}`),
    )
    .filter((file) => readFileSync(file, "utf8").includes("agentMcpAuthToken"))
    .map((file) => path.relative(sourceRoot, file).replaceAll("\\", "/"));
  expect(mentions).toEqual(["server/bootstrap.ts"]);
});

test("the production worker starts the daemon with no dependencies", () => {
  const worker = readFileSync(path.join(sourceRoot, "server", "daemon-worker.ts"), "utf8");
  const call = worker.slice(worker.indexOf("await createPaseoDaemon("));
  const args = call.slice(0, call.indexOf(");"));
  expect(args).not.toMatch(/agentMcpAuthToken/);
  expect(args.split("logger").length - 1).toBe(1);
  expect(args.trimEnd().endsWith("logger,")).toBe(true);
});
