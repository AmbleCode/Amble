import { open, realpath, readdir, lstat, mkdir, symlink } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { copilotHomeKey, COPILOT_ACCOUNT_DIAGNOSTICS } from "./accounts.js";

export type CopilotContinuationResolver = (input: {
  homeKey: string;
  sessionId: string;
  cwd: string;
  selectedHome: string;
}) => Promise<{ home: string; path: string }>;

function inside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}
function equalPath(a: string, b: string): boolean {
  return process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}
function unavailable(): Error {
  return new Error(
    `${COPILOT_ACCOUNT_DIAGNOSTICS.CONTINUATION_UNAVAILABLE}: Copilot cannot verify the saved conversation. Restore its original account and retry.`,
  );
}

async function knownHomes(
  homes: () => readonly string[],
  managedAccountRoot?: string,
): Promise<string[]> {
  const allowedHomes = [...homes()];
  if (managedAccountRoot) {
    const root = await realpath(managedAccountRoot).catch(() => null);
    for (const entry of root ? await readdir(root, { withFileTypes: true }) : []) {
      if (
        !entry.isDirectory() ||
        !/^cli-account-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(entry.name)
      )
        continue;
      const candidate = path.join(managedAccountRoot, entry.name);
      if (root && inside(root, await realpath(candidate))) allowedHomes.push(candidate);
    }
  }

  return allowedHomes;
}
async function verifyStart(target: string, sessionId: string, project: string): Promise<void> {
  const file = await open(target, "r");
  try {
    if (!(await file.stat()).isFile()) throw unavailable();
    const buffer = Buffer.alloc(65536);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    const firstLine = buffer.subarray(0, bytesRead).toString("utf8").split("\n")[0];
    const record = JSON.parse(firstLine) as {
      type?: string;
      data?: { sessionId?: string; context?: { cwd?: string } };
    };
    if (
      record.type !== "session.start" ||
      record.data?.sessionId !== sessionId ||
      typeof record.data.context?.cwd !== "string" ||
      !path.isAbsolute(record.data.context.cwd)
    )
      throw unavailable();
    if (!equalPath(project, await realpath(record.data.context.cwd))) throw unavailable();
  } finally {
    await file.close();
  }
}
async function verifyWorkspace(
  directory: string,
  sessionId: string,
  project: string,
): Promise<string> {
  // Native resume can take its cwd from workspace.yaml. Check that authority
  // as well as session.start so a stale or redirected workspace cannot win.
  const workspacePath = await realpath(path.join(directory, "workspace.yaml"));
  if (!inside(directory, workspacePath)) throw unavailable();
  const workspaceFile = await open(workspacePath, "r");
  try {
    const stat = await workspaceFile.stat();
    if (!stat.isFile() || stat.size > 65536) throw unavailable();
    const buffer = Buffer.alloc(65537);
    const { bytesRead } = await workspaceFile.read(buffer, 0, buffer.length, 0);
    if (bytesRead > 65536) throw unavailable();
    const workspace = parseYaml(buffer.subarray(0, bytesRead).toString("utf8"), {
      maxAliasCount: 0,
    }) as { id?: string; cwd?: string };
    if (
      workspace?.id !== sessionId ||
      typeof workspace.cwd !== "string" ||
      !path.isAbsolute(workspace.cwd) ||
      !equalPath(await realpath(workspace.cwd), project)
    )
      throw unavailable();
  } finally {
    await workspaceFile.close();
  }

  return workspacePath;
}
async function linkSession(
  selected: string,
  directory: string,
  sessionId: string,
): Promise<{ destination: string; selectedSessions: string }> {
  // Only the session directory is linked. Selected auth/config, permissions,
  // logs and databases remain independent; original artifacts are never copied.
  const selectedSessions = path.join(selected, "session-state");
  const rootState = await lstat(selectedSessions).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!rootState)
    await mkdir(selectedSessions).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    });
  const canonicalSelectedSessions = await realpath(selectedSessions);
  if (!equalPath(canonicalSelectedSessions, selectedSessions)) throw unavailable();
  const destination = path.join(selectedSessions, sessionId);
  const existing = await lstat(destination).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (existing) {
    // A pre-existing directory, dangling link or different target is not ours.
    if (!existing.isSymbolicLink() || !equalPath(await realpath(destination), directory))
      throw unavailable();
  } else {
    try {
      await symlink(directory, destination, process.platform === "win32" ? "junction" : "dir");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const linked = await lstat(destination);
    if (!linked.isSymbolicLink() || !equalPath(await realpath(destination), directory))
      throw unavailable();
  }

  return { destination, selectedSessions };
}

/** Keep the original native writer through an exact, checked per-session state link. */
export function createCopilotContinuationResolver(
  homes: () => readonly string[],
  managedAccountRoot?: string,
): CopilotContinuationResolver {
  return async ({ homeKey, sessionId, cwd, selectedHome }) => {
    try {
      if (
        !/^[a-f0-9]{64}$/.test(homeKey) ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(sessionId)
      )
        throw unavailable();
      const allowedHomes = await knownHomes(homes, managedAccountRoot);
      const origin = allowedHomes.find((home) => copilotHomeKey(home) === homeKey);
      if (
        !origin ||
        !allowedHomes.some((home) => equalPath(path.resolve(home), path.resolve(selectedHome)))
      )
        throw unavailable();
      const [home, selected, project] = await Promise.all([
        realpath(origin),
        realpath(selectedHome),
        realpath(cwd),
      ]);
      const sessions = await realpath(path.join(home, "session-state"));
      const directory = await realpath(path.join(sessions, sessionId));
      const target = await realpath(path.join(directory, "events.jsonl"));
      if (!inside(home, sessions) || !inside(sessions, directory) || !inside(directory, target))
        throw unavailable();
      await verifyStart(target, sessionId, project);
      const workspacePath = await verifyWorkspace(directory, sessionId, project);
      if (!equalPath(home, selected)) {
        const { destination, selectedSessions } = await linkSession(selected, directory, sessionId);
        // Revalidate both ancestors and the event target immediately before native load.
        if (
          !equalPath(await realpath(origin), home) ||
          !equalPath(await realpath(selectedHome), selected) ||
          !equalPath(await realpath(selectedSessions), selectedSessions) ||
          !equalPath(await realpath(path.join(destination, "events.jsonl")), target) ||
          !equalPath(await realpath(path.join(destination, "workspace.yaml")), workspacePath)
        )
          throw unavailable();
      }
      return { home: origin, path: target };
    } catch {
      throw unavailable();
    }
  };
}
