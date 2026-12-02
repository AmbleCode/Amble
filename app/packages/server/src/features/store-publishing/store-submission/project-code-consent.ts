/**
 * Owner consent for executing a project's Expo configuration during Publish inspection
 * (ADR-0051). `app.config.js` and `app.config.ts` are code, so the host reads them only
 * after the Owner allows the exact contents it showed them. Consent is stored under the
 * daemon home, never in the project, and is keyed to the project and the content hash.
 *
 * Scope: only the two config files are hashed. Files they import are not, so a change to
 * a required helper does not ask again. See ADR-0051 for that recorded limit.
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { z } from "zod";
import { STORE_SUBMISSION_CODES, StoreSubmissionError } from "./errors.js";
import {
  resolvePublishProjectRoot,
  type PublishProjectRef,
  type PublishWorkspaceRef,
} from "./owner-scripts.js";
import type { StoreReleaseEnvironment } from "./inspect.js";

export const PROJECT_CODE_CONFIG_FILES = ["app.config.js", "app.config.ts"] as const;

const ConsentRecordSchema = z.object({
  version: z.literal(1),
  projectRoot: z.string(),
  configHash: z.string().min(1).max(128),
  grantedAt: z.string().max(40),
});

export type ProjectCodeConsentStatusValue = "not-required" | "required" | "stale" | "granted";

export interface ProjectCodeConsentStatus {
  status: ProjectCodeConsentStatusValue;
  configHash: string | null;
}

export interface ProjectCodeConsent {
  status(cwd: string): Promise<ProjectCodeConsentStatus>;
  grant(
    cwd: string,
    shownHash: string,
  ): Promise<{ status: "saved" | "stale"; configHash: string | null }>;
  /** True when the host may evaluate project config; false when it must stay static. */
  allows(cwd: string): Promise<boolean>;
}

/** SHA-256 over the names and bytes of every executable config file present. */
export function projectCodeConfigHash(
  env: Pick<StoreReleaseEnvironment, "exists" | "join" | "readTextFile">,
  cwd: string,
): string | null {
  const present = PROJECT_CODE_CONFIG_FILES.filter((name) => env.exists(env.join(cwd, name)));
  if (present.length === 0) return null;
  const hash = createHash("sha256");
  for (const name of present) {
    hash.update(name);
    hash.update("\0");
    hash.update(env.readTextFile(env.join(cwd, name)) ?? "");
    hash.update("\0");
  }
  return hash.digest("hex");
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
    STORE_SUBMISSION_CODES.projectCodeConsentStorage,
    "The saved configuration consent for this project could not be read or written on this computer.",
    "Check the publish-config-consent folder in the Amble home directory, then try again.",
  );
}

export interface ProjectCodeConsentStore {
  read(projectRoot: string): Promise<z.infer<typeof ConsentRecordSchema> | null>;
  write(projectRoot: string, configHash: string): Promise<void>;
}

export function createProjectCodeConsentStore(directory: string): ProjectCodeConsentStore {
  const file = async (projectRoot: string) =>
    join(directory, `${await projectKey(projectRoot)}.json`);
  return {
    async read(projectRoot) {
      let raw: string;
      try {
        raw = await readFile(await file(projectRoot), "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw storageError();
      }
      try {
        return ConsentRecordSchema.parse(JSON.parse(raw));
      } catch {
        // A damaged record must never read as consent.
        throw storageError();
      }
    },
    async write(projectRoot, configHash) {
      const target = await file(projectRoot);
      const staging = `${target}.${randomUUID()}.tmp`;
      try {
        await mkdir(directory, { recursive: true, mode: 0o700 });
        await writeFile(
          staging,
          `${JSON.stringify(
            ConsentRecordSchema.parse({
              version: 1,
              projectRoot,
              configHash,
              grantedAt: new Date().toISOString(),
            }),
            null,
            2,
          )}\n`,
          { mode: 0o600, flag: "wx" },
        );
        await rename(staging, target);
      } catch {
        throw storageError();
      }
    },
  };
}

export function createProjectCodeConsent(options: {
  /** The daemon home. The store is `<home>/publish-config-consent/`. */
  home: string;
  environment: Pick<StoreReleaseEnvironment, "exists" | "join" | "readTextFile">;
  projects(): Promise<readonly PublishProjectRef[]>;
  workspaces(): Promise<readonly PublishWorkspaceRef[]>;
  isOwner(): boolean;
}): ProjectCodeConsent {
  const store = createProjectCodeConsentStore(join(options.home, "publish-config-consent"));
  const rootFor = async (cwd: string) =>
    resolvePublishProjectRoot(cwd, await options.projects(), await options.workspaces());
  const assertOwner = () => {
    if (!options.isOwner())
      throw new StoreSubmissionError(
        STORE_SUBMISSION_CODES.projectCodeConsentOwnerRequired,
        "Only an Owner of this computer can allow Publish to read this project's configuration.",
      );
  };
  const status = async (cwd: string): Promise<ProjectCodeConsentStatus> => {
    const configHash = projectCodeConfigHash(options.environment, cwd);
    if (configHash === null) return { status: "not-required", configHash: null };
    const root = await rootFor(cwd);
    let record: Awaited<ReturnType<ProjectCodeConsentStore["read"]>>;
    try {
      record = await store.read(root);
    } catch {
      // Fail closed: a damaged or unreadable record never authorizes execution.
      return { status: "required", configHash };
    }
    if (!record) return { status: "required", configHash };
    return {
      status: record.configHash === configHash ? "granted" : "stale",
      configHash,
    };
  };
  return {
    status,
    async grant(cwd, shownHash) {
      assertOwner();
      const root = await rootFor(cwd);
      const currentHash = projectCodeConfigHash(options.environment, cwd);
      if (currentHash === null) return { status: "saved", configHash: null };
      if (currentHash !== shownHash) return { status: "stale", configHash: currentHash };
      await store.write(root, currentHash);
      return { status: "saved", configHash: currentHash };
    },
    async allows(cwd) {
      const current = await status(cwd);
      return current.status === "granted" || current.status === "not-required";
    },
  };
}
