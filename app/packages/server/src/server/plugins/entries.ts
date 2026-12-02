import { stat } from "node:fs/promises";
import path from "node:path";
// Authored plugins are compiled from source when they load, so their entry points
// stay TypeScript. The built-in plugins are emitted by the server build
// (packages/server/scripts/build-builtin-plugins.mjs) as compiled JavaScript,
// because the desktop packager strips every `@getpaseo` TypeScript file out of the
// asar and a TypeScript payload reaches an installed host with no entry points.
const CLIENT_ENTRY_FILENAMES = ["index.client.ts", "index.client.tsx"] as const;
const SERVER_ENTRY_FILENAMES = ["index.server.ts", "index.server.tsx"] as const;
const COMPILED_CLIENT_ENTRY_FILENAMES = ["index.client.js"] as const;
const COMPILED_SERVER_ENTRY_FILENAMES = ["index.server.js"] as const;
const LEGACY_ENTRY_FILENAMES = ["index.ts", "index.tsx"] as const;

async function findEntry(directory: string, filenames: readonly string[]): Promise<string | null> {
  for (const filename of filenames) {
    const filePath = path.join(directory, filename);
    const info = await stat(filePath).catch(() => null);
    if (info?.isFile()) return filePath;
  }
  return null;
}

export interface ResolveEntryPathsOptions {
  /**
   * Also accept the compiled `index.client.js`/`index.server.js` a build emits.
   * Only the built-in plugins ship compiled; authored plugins are still compiled
   * from TypeScript when they load.
   */
  allowCompiledEntries?: boolean;
}

export async function resolveEntryPaths(
  directory: string,
  options: ResolveEntryPathsOptions = {},
): Promise<{
  client: string | null;
  server: string | null;
}> {
  const clientFilenames: readonly string[] = options.allowCompiledEntries
    ? [...CLIENT_ENTRY_FILENAMES, ...COMPILED_CLIENT_ENTRY_FILENAMES]
    : CLIENT_ENTRY_FILENAMES;
  const serverFilenames: readonly string[] = options.allowCompiledEntries
    ? [...SERVER_ENTRY_FILENAMES, ...COMPILED_SERVER_ENTRY_FILENAMES]
    : SERVER_ENTRY_FILENAMES;
  const [client, server] = await Promise.all([
    findEntry(directory, clientFilenames),
    findEntry(directory, serverFilenames),
  ]);
  if (client || server) return { client, server };
  const legacyEntry = await findEntry(directory, LEGACY_ENTRY_FILENAMES);
  if (legacyEntry) {
    throw new Error(
      "This plugin uses an older foundation entry point and cannot run in Amble. Ask its author to migrate to index.client.tsx and/or index.server.ts entry points. Help: https://www.amblecode.com/docs/troubleshooting.html#plugin-migration",
    );
  }
  throw new Error(
    `Plugin entry points are missing: expected ${clientFilenames.join(
      " or ",
    )} and/or ${serverFilenames.join(" or ")} in ${directory}`,
  );
}
