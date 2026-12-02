import {
  ENVIRONMENT_MAX_RECIPE_BYTES,
  ENVIRONMENT_RECIPE_FILE,
  type EnvironmentScope,
} from "@getpaseo/protocol/workspace-environments";
import {
  PROJECT_DATA_DIRECTORIES,
  PROJECT_DATA_DIRECTORY,
  projectDataPath,
} from "@getpaseo/protocol/project-data-folder";
import {
  createExplorerEntry,
  importExplorerFile,
  readExplorerFile,
  resolveExplorerLaunchTarget,
} from "../../../server/file-explorer/service.js";
import { EnvironmentError } from "./errors.js";
import { environmentHash } from "./service.js";
import type { EnvironmentRepositoryPort } from "./ports.js";

/** Production adapter over the existing scoped filesystem gateway, including no-follow writes and CAS. */
export function createEnvironmentRepositoryPort(options: {
  /** Resolve ONLY from current host registries; verify workspace.projectId and archive state. */
  resolve(scope: EnvironmentScope): Promise<{ repositoryRoot: string; workspaceDirectory: string }>;
  /** Current host/workspace/project write authority, rechecked at the gateway's commit. */
  authorizeWrite(scope: EnvironmentScope): Promise<boolean>;
}): EnvironmentRepositoryPort {
  /** The recipe stays in the folder that holds it: `.amble/`, else a pre-rename `.lyre/`. */
  async function read(root: string) {
    for (const directory of PROJECT_DATA_DIRECTORIES) {
      try {
        const file = await readExplorerFile({
          root,
          relativePath: projectDataPath(directory, ENVIRONMENT_RECIPE_FILE),
          maxBytes: ENVIRONMENT_MAX_RECIPE_BYTES,
        });
        if (file.encoding !== "utf-8" || file.content === undefined)
          throw new EnvironmentError("ENVIRONMENT_INVALID");
        return { ...file, directory };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw new EnvironmentError("ENVIRONMENT_INVALID");
      }
    }
    return null;
  }
  return {
    async read(scope) {
      return (await read((await options.resolve(scope)).repositoryRoot))?.content ?? null;
    },
    async compareAndWrite(scope, expectedHash, contents, authorizeCurrent) {
      const { repositoryRoot: root } = await options.resolve(scope);
      let denied = false;
      const authorize = Object.assign(
        async () => {
          const allowed = (await options.authorizeWrite(scope)) && (await authorizeCurrent());
          denied ||= !allowed;
          return allowed;
        },
        {
          current: () => {
            const allowed = authorizeCurrent.current();
            denied ||= !allowed;
            return allowed;
          },
        },
      );
      if (!(await authorize())) throw new EnvironmentError("ENVIRONMENT_DENIED");
      const current = await read(root);
      if (environmentHash(current?.content ?? '{"version":1,"recipes":[]}') !== expectedHash)
        throw new EnvironmentError("ENVIRONMENT_CONFLICT");
      // Creating the recipe directory is a write too; retain the calling Session's final fence.
      if (!current) {
        const directory = await createExplorerEntry({
          root,
          parentPath: ".",
          name: PROJECT_DATA_DIRECTORY,
          kind: "directory",
          authorizeWrite: authorize,
        });
        if (directory.status === "error" && denied)
          throw new EnvironmentError("ENVIRONMENT_DENIED");
        // An existing directory is expected when only the recipe is absent. The import gateway
        // diagnoses other directory failures without introducing raw repository writes here.
      }
      const result = await importExplorerFile({
        root,
        relativePath: projectDataPath(
          current?.directory ?? PROJECT_DATA_DIRECTORY,
          ENVIRONMENT_RECIPE_FILE,
        ),
        contentBase64: Buffer.from(contents).toString("base64"),
        expectedRevision: current?.revision ?? null,
        authorizeWrite: authorize,
      });
      if (result.status === "conflict" || result.status === "exists")
        throw new EnvironmentError("ENVIRONMENT_CONFLICT");
      if (result.status !== "imported")
        throw new EnvironmentError(denied ? "ENVIRONMENT_DENIED" : "ENVIRONMENT_STORAGE");
    },
    async executionDirectory(scope) {
      const { workspaceDirectory } = await options.resolve(scope);
      const target = await resolveExplorerLaunchTarget(
        { root: workspaceDirectory, relativePath: "." },
        "project",
      );
      return target.absolutePath;
    },
  };
}
