import {
  ProjectAppLaunchProfileSchema,
  type ProjectAppLaunchProfile,
} from "@getpaseo/protocol/host-settings";

export const launchPresets = [
  { id: "none", value: "none", label: "Open application" },
  { id: "unity", value: "unity", label: "Unity project" },
  { id: "photoshop", value: "photoshop", label: "Photoshop document" },
  { id: "blender", value: "blender", label: "Blender document" },
  { id: "soma", value: "soma", label: "SOMA application" },
  { id: "custom", value: "custom", label: "Custom project application" },
];
export interface ProjectLaunchDraft {
  preset: string;
  target: "project" | "file";
  arguments: string;
  extensions: string;
}
export function launchPreset(preset: string): ProjectLaunchDraft {
  if (preset === "unity")
    return { preset, target: "project", arguments: "-projectPath\n{project}", extensions: "" };
  if (preset === "blender")
    return {
      preset,
      target: "file",
      arguments: "--disable-autoexec\n{file}",
      extensions: ".blend",
    };
  return {
    preset,
    target: "file",
    arguments: "{file}",
    extensions: preset === "photoshop" ? ".psd, .psb" : "",
  };
}
export function openLaunchDraft(
  app: { projectTool?: string; projectLaunch?: ProjectAppLaunchProfile } | null,
): ProjectLaunchDraft {
  if (!app?.projectLaunch) return launchPreset(app?.projectTool === "soma" ? "soma" : "none");
  return {
    preset: ["unity", "photoshop", "blender"].includes(app.projectTool ?? "")
      ? app.projectTool!
      : "custom",
    target: app.projectLaunch.target,
    arguments: app.projectLaunch.arguments.join("\n"),
    extensions: app.projectLaunch.extensions?.join(", ") ?? "",
  };
}
export function parseLaunchDraft(draft: ProjectLaunchDraft): {
  projectTool?: string;
  projectLaunch?: ProjectAppLaunchProfile;
  error: string | null;
} {
  if (draft.preset === "none") return { error: null };
  if (draft.preset === "soma") return { projectTool: "soma", error: null };
  const parsed = ProjectAppLaunchProfileSchema.safeParse({
    target: draft.target,
    arguments: draft.arguments.split(/\r?\n/),
    ...(draft.extensions.trim()
      ? {
          extensions: draft.extensions
            .split(",")
            .map((extension) => extension.trim().toLowerCase()),
        }
      : {}),
  });
  return parsed.success
    ? { projectTool: draft.preset, projectLaunch: parsed.data, error: null }
    : {
        error:
          "Use one argument per line, with {project} or {file} on its own line. File extensions start with a dot.",
      };
}
