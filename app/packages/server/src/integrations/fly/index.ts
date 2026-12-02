/**
 * Fly.io through flyctl. Command, token and install facts were checked against docs.fly.io on
 * 2026-11-25. Hosting only; Amble's own cloud computers use `integrations/fly-machines`.
 */
export const flyWebCommands = {
  auth: ["auth", "whoami"],
  login: ["auth", "login"],
};

interface FlyProject {
  read(path: string): string | null;
  holdsSavedKeys(): boolean;
}

type FlyTarget =
  | { ok: true; args: string[]; destination: string; summary: string }
  | { ok: false; reason: string };

const refuse = (reason: string): FlyTarget => ({ ok: false, reason });

/** The app name is a top-level key, so reading stops at the first table. */
function appName(config: string): string | null {
  for (const line of config.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) return null;
    const match = /^\s*app\s*=\s*(?:"([^"]*)"|'([^']*)')\s*(#.*)?$/.exec(line);
    if (match) return match[1] ?? match[2] ?? null;
  }
  return null;
}

/**
 * Fly's builder receives the project folder and follows .dockerignore, not .gitignore, so a
 * saved key could end up in a public image.
 */
function excludesAmbleFolders(project: FlyProject): boolean {
  const lines = (project.read(".dockerignore") ?? "").split(/\r?\n/).map((line) =>
    line
      .trim()
      .replace(/^(\*\*\/|\/)/, "")
      .replace(/\/(\*\*)?$/, ""),
  );
  if (lines.some((line) => line.startsWith("!"))) return false;
  return [".amble", ".lyre"].every((folder) => lines.includes(folder));
}

export function flyDeployTarget(project: FlyProject): FlyTarget {
  const config = project.read("fly.toml");
  if (config === null)
    return refuse(
      "Create the app once: run fly launch in a terminal on this computer, then check again.",
    );
  const name = appName(config);
  if (!name || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(name))
    return refuse('Set the top-level "app" name in fly.toml, then check again.');
  if (project.holdsSavedKeys() && !excludesAmbleFolders(project))
    return refuse(
      "Add .amble and .lyre to .dockerignore so saved publishing keys are not sent to Fly's builder, then check again.",
    );
  return {
    ok: true,
    args: ["deploy", "--remote-only"],
    destination: name,
    summary: `Runs flyctl deploy --remote-only on this computer. Fly.io builds this folder and deploys the app ${name}, which can be publicly reachable.`,
  };
}
