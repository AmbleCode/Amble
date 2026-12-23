/**
 * Publish scripts the Owner created (ADR-0324). They are saved under the daemon home, never in
 * the project directory, and are the only project commands Publish runs. Project files can
 * only suggest them.
 *
 * This limits what Amble's own APIs run. It is not a sandbox: software running as the same
 * operating-system user can edit the saved file or the files a saved command executes.
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { z } from "zod";
import { STORE_SUBMISSION_CODES, StoreSubmissionError } from "./errors.js";
import { isWithinAnyRoot } from "./publish-cwd.js";

export const MAX_OWNER_SCRIPTS = 50;
export const MAX_OWNER_DESKTOP_SCRIPTS = 20;

const Program = z.string().trim().min(1).max(500);
const Args = z.array(z.string().max(2000)).max(100);

const OwnerScriptSchema = z.object({
  id: z.string().min(1).max(120),
  label: z.string().min(1).max(200),
  program: Program,
  args: Args,
  desktop: z.boolean(),
  /** Digest of package.json `scripts` when the command runs them, else null. */
  pin: z.string().nullable(),
});

const OwnerVersionBumpSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("command"),
    program: Program,
    args: Args,
    credentials: z.boolean(),
    pin: z.string().nullable(),
  }),
  /** The Owner declined the project's suggestion and keeps Amble's default increment. */
  z.object({ mode: z.literal("default") }),
]);

const OwnerPublishConfigSchema = z.object({
  version: z.literal(1),
  projectRoot: z.string(),
  scripts: z.array(OwnerScriptSchema).max(MAX_OWNER_SCRIPTS),
  versionBump: OwnerVersionBumpSchema.nullable(),
});

export type OwnerScript = z.infer<typeof OwnerScriptSchema>;
export type OwnerVersionBump = z.infer<typeof OwnerVersionBumpSchema>;
export type OwnerPublishConfig = z.infer<typeof OwnerPublishConfigSchema>;

export function emptyOwnerPublishConfig(projectRoot = ""): OwnerPublishConfig {
  return { version: 1, projectRoot, scripts: [], versionBump: null };
}

/** The command line as shown for review. Arguments with spaces or quotes stay distinct. */
export function formatPublishCommand(program: string, args: readonly string[]): string {
  return [program, ...args]
    .map((part) => {
      if (part.length > 0 && !/[\s"']/.test(part)) return part;
      if (!part.includes('"')) return `"${part}"`;
      if (!part.includes("'")) return `'${part}'`;
      return part
        .split('"')
        .map((piece) => `"${piece}"`)
        .join(`'"'`);
    })
    .join(" ");
}

const PACKAGE_MANAGERS = new Set(["npm", "pnpm", "yarn", "bun"]);

/**
 * `npm run release` executes whatever package.json says today, so a saved package-manager
 * command remembers the `scripts` block it was reviewed with.
 */
export function readCommandPin(
  env: { readTextFile(path: string): string | null; join(...parts: string[]): string },
  cwd: string,
  program: string,
): string | null {
  const name = program
    .split(/[\\/]/)
    .pop()!
    .toLowerCase()
    .replace(/\.(cmd|exe|bat|ps1)$/, "");
  if (!PACKAGE_MANAGERS.has(name)) return null;
  let scripts: unknown;
  try {
    scripts = (
      JSON.parse(env.readTextFile(env.join(cwd, "package.json")) ?? "") as {
        scripts?: unknown;
      }
    ).scripts;
  } catch {
    scripts = undefined;
  }
  const entries =
    scripts && typeof scripts === "object"
      ? Object.entries(scripts).sort(([a], [b]) => a.localeCompare(b))
      : [];
  return createHash("sha256").update(JSON.stringify(entries)).digest("hex");
}

export interface PublishProjectRef {
  projectId: string;
  rootPath: string;
}

export interface PublishWorkspaceRef {
  /** Null for a projectless workspace, whose scripts belong to its own folder. */
  projectId: string | null;
  cwd: string;
}

/**
 * Scripts belong to a project, so a worktree workspace shares its project's scripts. The
 * mapping comes from the host's own registry, never from anything inside the folder.
 */
export function resolvePublishProjectRoot(
  cwd: string,
  projects: readonly PublishProjectRef[],
  workspaces: readonly PublishWorkspaceRef[],
): string {
  const containing = [
    ...workspaces.map((entry) => ({ root: entry.cwd, projectId: entry.projectId })),
    ...projects.map((entry) => ({ root: entry.rootPath, projectId: entry.projectId })),
  ]
    .filter((entry) => entry.root && isWithinAnyRoot([entry.root], cwd))
    .sort((a, b) => resolve(b.root).length - resolve(a.root).length)[0];
  if (!containing) return cwd;
  return (
    projects.find((project) => project.projectId === containing.projectId)?.rootPath ??
    containing.root
  );
}

async function projectKey(projectRoot: string): Promise<string> {
  let real = resolve(projectRoot);
  try {
    real = await realpath(real);
  } catch {
    // A missing folder keeps its resolved spelling.
  }
  if (process.platform === "win32") real = real.toLowerCase();
  return createHash("sha256").update(real).digest("hex");
}

function storageError(): StoreSubmissionError {
  return new StoreSubmissionError(
    STORE_SUBMISSION_CODES.scriptStorage,
    "The saved publish scripts for this project could not be read or written on this computer.",
    "Check the publish-scripts folder in the Amble home directory, then try again.",
  );
}

export interface OwnerScriptStore {
  read(projectRoot: string): Promise<OwnerPublishConfig>;
  write(projectRoot: string, config: OwnerPublishConfig): Promise<void>;
}

export function createOwnerScriptStore(directory: string): OwnerScriptStore {
  const file = async (projectRoot: string) =>
    join(directory, `${await projectKey(projectRoot)}.json`);
  return {
    async read(projectRoot) {
      let raw: string;
      try {
        raw = await readFile(await file(projectRoot), "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT")
          return emptyOwnerPublishConfig(projectRoot);
        throw storageError();
      }
      try {
        return OwnerPublishConfigSchema.parse(JSON.parse(raw));
      } catch {
        // Never treat a damaged file as empty: the next save would silently discard it.
        throw storageError();
      }
    },
    async write(projectRoot, config) {
      const target = await file(projectRoot);
      const staging = `${target}.${randomUUID()}.tmp`;
      try {
        await mkdir(directory, { recursive: true, mode: 0o700 });
        await writeFile(
          staging,
          `${JSON.stringify(OwnerPublishConfigSchema.parse({ ...config, projectRoot }), null, 2)}\n`,
          { mode: 0o600, flag: "wx" },
        );
        await rename(staging, target);
      } catch {
        throw storageError();
      }
    },
  };
}

/** What a publish session needs: this project's saved scripts and live Owner authority. */
export interface OwnerPublishScripts {
  read(cwd: string): Promise<OwnerPublishConfig>;
  /** Refuses unless the connection is currently an Owner, checked again before writing. */
  update(cwd: string, change: (config: OwnerPublishConfig) => OwnerPublishConfig): Promise<void>;
  isOwner(): boolean;
}

/** Read-only access for host surfaces that must never change a script, such as agent tools. */
export function createOwnerScriptReader(
  home: string,
  projects: { list(): Promise<readonly PublishProjectRef[]> },
  workspaces: { listAll(): Promise<readonly PublishWorkspaceRef[]> },
): (cwd: string) => Promise<OwnerPublishConfig> {
  return createOwnerPublishScripts({
    home,
    projects: () => projects.list(),
    workspaces: () => workspaces.listAll(),
    isOwner: () => false,
  }).read;
}

export function createOwnerPublishScripts(options: {
  /** The daemon home. The store is `<home>/publish-scripts/`. */
  home: string;
  projects(): Promise<readonly PublishProjectRef[]>;
  workspaces(): Promise<readonly PublishWorkspaceRef[]>;
  isOwner(): boolean;
}): OwnerPublishScripts {
  const store = createOwnerScriptStore(join(options.home, "publish-scripts"));
  // Changes apply one at a time so two saves cannot overwrite each other.
  let changes: Promise<unknown> = Promise.resolve();
  const rootFor = async (cwd: string) =>
    resolvePublishProjectRoot(cwd, await options.projects(), await options.workspaces());
  const assertOwner = () => {
    if (!options.isOwner())
      throw new StoreSubmissionError(
        STORE_SUBMISSION_CODES.scriptOwnerRequired,
        "Only an Owner of this computer can create, change or delete publish scripts.",
      );
  };
  return {
    isOwner: () => options.isOwner(),
    async read(cwd) {
      return store.read(await rootFor(cwd));
    },
    async update(cwd, change) {
      assertOwner();
      const apply = async () => {
        const root = await rootFor(cwd);
        const next = change(await store.read(root));
        // The reads awaited, so authority is checked again at the write.
        assertOwner();
        await store.write(root, next);
      };
      const result = changes.then(apply);
      changes = result.catch(() => undefined);
      await result;
    },
  };
}
