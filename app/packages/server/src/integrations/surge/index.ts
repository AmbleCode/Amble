/**
 * Surge through its CLI. Command, token and install facts were checked against surge.sh/docs on
 * 2026-11-25. Surge uploads a built folder to the domain named in its CNAME file.
 */
export const surgeWebCommands = {
  auth: ["whoami"],
  login: ["login"],
};

/** Built output folders, in the order checked. The project folder itself is never uploaded. */
export const SURGE_OUTPUT_FOLDERS = ["dist", "build", "out", "_site", "public"];

interface SurgeProject {
  read(path: string): string | null;
  exists(path: string): boolean;
  isPublishableFolder(path: string): boolean;
}

type SurgeTarget =
  | { ok: true; args: string[]; destination: string; summary: string }
  | { ok: false; reason: string };

const DOMAIN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function surgeDeployTarget(project: SurgeProject): SurgeTarget {
  const folder = SURGE_OUTPUT_FOLDERS.find(
    (name) =>
      project.exists(`${name}/CNAME`) &&
      project.exists(`${name}/index.html`) &&
      project.isPublishableFolder(name),
  );
  const domain = folder
    ? (project.read(`${folder}/CNAME`) ?? "").trim().split(/\r?\n/)[0]!.trim().toLowerCase()
    : "";
  if (!folder || !DOMAIN.test(domain))
    return {
      ok: false,
      reason: `Build the project so one of ${SURGE_OUTPUT_FOLDERS.join(", ")} has index.html and a CNAME file naming your domain (for example my-app.surge.sh).`,
    };
  return {
    ok: true,
    args: [`./${folder}`, domain],
    destination: domain,
    summary: `Runs surge on this computer, uploading ${folder} as it is now to ${domain}. Amble does not build it first. The site is publicly reachable.`,
  };
}
