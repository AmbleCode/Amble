import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { compilePlugin } from "../compiler.js";
import { resolveEntryPaths } from "../entries.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

async function pluginDirectory(files: Record<string, string>): Promise<string> {
  const root = await createTempDir("paseo-packaged-plugin-", { cleanup: "manual" });
  roots.push(root);
  for (const [name, contents] of Object.entries(files)) {
    const file = path.join(root, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, contents, "utf8");
  }
  return root;
}

// The packaged desktop app strips every `@getpaseo` TypeScript file from the asar
// (packages/desktop/electron-builder.yml), so the built-in plugins the daemon
// loads from dist reach an installed host as compiled JavaScript. These cases pin
// the compiled entry shape end to end: resolve, then bundle.
const PACKAGED_FILES: Record<string, string> = {
  "index.server.js": [
    'import { fetchUsage } from "./server/usage.js";',
    'import { inputSchema } from "./shared/input.js";',
    "",
    "export default function contribute(server) {",
    "  server.registerUsageSource({",
    '    id: "packaged-fixture",',
    '    label: "Packaged fixture",',
    "    input: inputSchema,",
    "    fetch: fetchUsage,",
    "  });",
    "  return () => {};",
    "}",
    "",
  ].join("\n"),
  "server/usage.js": [
    "export async function fetchUsage() {",
    '  return { status: "unavailable", windows: [] };',
    "}",
    "",
  ].join("\n"),
  "shared/input.js": [
    'import { z } from "zod";',
    "",
    "export const inputSchema = z.object({ apiKey: z.string().min(1) });",
    "",
  ].join("\n"),
};

const SOURCE_FILES: Record<string, string> = {
  "index.server.ts": [
    'import { fetchUsage } from "./server/usage.js";',
    'import { inputSchema } from "./shared/input.js";',
    "",
    "export default function contribute(server: { registerUsageSource(source: unknown): void }) {",
    '  server.registerUsageSource({ id: "source-fixture", input: inputSchema, fetch: fetchUsage });',
    "  return () => {};",
    "}",
    "",
  ].join("\n"),
  "server/usage.ts": [
    "export async function fetchUsage(): Promise<{ status: string; windows: never[] }> {",
    '  return { status: "unavailable", windows: [] };',
    "}",
    "",
  ].join("\n"),
  "shared/input.ts": [
    'import { z } from "zod";',
    "",
    "export const inputSchema = z.object({ apiKey: z.string().min(1) });",
    "",
  ].join("\n"),
};

test("a compiled built-in plugin resolves and compiles from its packaged entry point", async () => {
  const directory = await pluginDirectory(PACKAGED_FILES);

  const entries = await resolveEntryPaths(directory, { allowCompiledEntries: true });

  expect(entries).toEqual({ client: null, server: path.join(directory, "index.server.js") });
  const bundles = await compilePlugin(entries);
  expect(bundles.serverBundle).toContain("packaged-fixture");
  expect(bundles.clientBundle).toBeNull();
});

test("the source shape keeps resolving the TypeScript entry points", async () => {
  const directory = await pluginDirectory(SOURCE_FILES);

  await expect(resolveEntryPaths(directory)).resolves.toEqual({
    client: null,
    server: path.join(directory, "index.server.ts"),
  });
  await expect(resolveEntryPaths(directory, { allowCompiledEntries: true })).resolves.toEqual({
    client: null,
    server: path.join(directory, "index.server.ts"),
  });
  const bundles = await compilePlugin(await resolveEntryPaths(directory));
  expect(bundles.serverBundle).toContain("source-fixture");
});

test("an authored plugin still cannot use a compiled entry point", async () => {
  const directory = await pluginDirectory(PACKAGED_FILES);

  await expect(resolveEntryPaths(directory)).rejects.toThrow("Plugin entry points are missing");
});

test("a packaged plugin with no entry point at all still fails closed", async () => {
  const directory = await pluginDirectory({
    "server/usage.js": PACKAGED_FILES["server/usage.js"]!,
  });

  await expect(resolveEntryPaths(directory)).rejects.toThrow(
    `Plugin entry points are missing: expected index.client.ts or index.client.tsx and/or index.server.ts or index.server.tsx in ${directory}`,
  );
  await expect(resolveEntryPaths(directory, { allowCompiledEntries: true })).rejects.toThrow(
    "Plugin entry points are missing: expected index.client.ts or index.client.tsx or index.client.js and/or index.server.ts or index.server.tsx or index.server.js in " +
      directory,
  );
});

test("the legacy single-entry layout is still reported as a migration, not a missing entry", async () => {
  const directory = await pluginDirectory({ "index.ts": "export default () => () => {};" });

  await expect(resolveEntryPaths(directory, { allowCompiledEntries: true })).rejects.toThrow(
    /uses an older foundation entry point/,
  );
});
