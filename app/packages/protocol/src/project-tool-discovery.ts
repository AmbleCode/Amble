import { z } from "zod";
import type { ProjectAppLaunchProfile } from "./host-settings.js";
import { StreamSourceIdSchema } from "./remote-desktop.js";

export const PROJECT_TOOL_DISCOVERY_FEATURE = "projectToolDiscovery" as const;

export interface InstalledProjectTool {
  projectTool: "unity" | "photoshop" | "blender";
  projectLaunch: ProjectAppLaunchProfile;
}

/** Only native application targets from the host's catalog, never shell commands. */
export function isInstalledApplicationTarget(target: string): boolean {
  if (
    !target ||
    target.length > 500 ||
    Array.from(target).some((character) => character.charCodeAt(0) < 32)
  )
    return false;
  return (
    /^(?:[A-Za-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+[\\/]).+\.exe$/i.test(target) ||
    (target.startsWith("/") && !target.includes("\\") && /\.app$/i.test(target))
  );
}

/** Classification of a host catalog entry, never permission to run its target. */
export function matchInstalledProjectTool(app: {
  name: string;
  target: string;
}): InstalledProjectTool | null {
  const target = app.target;
  if (
    !isInstalledApplicationTarget(target) ||
    /(?:^|[\s_.-])(?:hub|elements|installer|install|setup|uninstall)(?:$|[\s_.-])/i.test(app.name)
  )
    return null;
  const basename = target.split(/[\\/]/).at(-1)!;
  if (/^Unity\.(?:exe|app)$/i.test(basename))
    return {
      projectTool: "unity",
      projectLaunch: { target: "project", arguments: ["-projectPath", "{project}"] },
    };
  if (/^(?:Photoshop\.exe|(?:Adobe )?Photoshop(?: 20\d{2})?\.app)$/i.test(basename))
    return {
      projectTool: "photoshop",
      projectLaunch: { target: "file", arguments: ["{file}"], extensions: [".psd", ".psb"] },
    };
  if (/^Blender\.(?:exe|app)$/i.test(basename))
    return {
      projectTool: "blender",
      projectLaunch: {
        target: "file",
        arguments: ["--disable-autoexec", "{file}"],
        extensions: [".blend"],
      },
    };
  return null;
}

/** Owner registration accepts only a catalog handle and an active project identity. */
export const ProjectToolRegisterRequestSchema = z
  .object({
    type: z.literal("project.tools.register.request"),
    requestId: z.string().min(1).max(200),
    appId: z.string().min(1).max(200),
    projectId: z.string().min(1).max(200),
    /** Explicit browse fallback: save/open the app without project/document arguments. */
    applicationOnly: z.literal(true).optional(),
  })
  .strict();
export type ProjectToolRegisterRequest = z.infer<typeof ProjectToolRegisterRequestSchema>;

export const ProjectToolRegisterResponseSchema = z
  .object({
    type: z.literal("project.tools.register.response"),
    payload: z
      .object({
        requestId: z.string().min(1).max(200),
        /** Actual saved stream source identity; no executable, arguments or host path. */
        sourceId: StreamSourceIdSchema,
      })
      .strict(),
  })
  .strict();
export type ProjectToolRegisterResponse = z.infer<typeof ProjectToolRegisterResponseSchema>;
