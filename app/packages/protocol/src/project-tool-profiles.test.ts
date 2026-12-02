import { expect, test } from "vitest";
import { ProjectAppLaunchProfileSchema, RemoteDesktopStreamAppSchema } from "./host-settings.js";
test("owner launch profiles retain bounded literal argument vectors and older saved apps", () => {
  const app = { id: "photoshop", kind: "file", targetRef: "C:/Apps/Photoshop.exe" };
  expect(RemoteDesktopStreamAppSchema.parse(app)).toEqual(app);
  const projectLaunch = { target: "file", arguments: ["{file}"], extensions: [".psd", ".psb"] };
  expect(
    RemoteDesktopStreamAppSchema.parse({ ...app, projectTool: "photoshop", projectLaunch })
      .projectLaunch,
  ).toEqual(projectLaunch);
  expect(
    ProjectAppLaunchProfileSchema.parse({
      target: "project",
      arguments: ["-projectPath", "{project}"],
    }),
  ).toEqual({ target: "project", arguments: ["-projectPath", "{project}"] });
});
test("rejects partial, unknown, embedded, wrong-target and oversized launch placeholders", () => {
  const invalid = [
    { target: "file", arguments: ["{project}"] },
    { target: "project", arguments: ["{file}", "{project}"] },
    { target: "file", arguments: ["--file={file}"] },
    { target: "file", arguments: ["{file}", "{unknown}"] },
    { target: "file", arguments: ["{file}", "bad\0value"] },
    { target: "file", arguments: ["{file}", ...Array(64).fill("extra")] },
    { target: "file", arguments: ["{file}"], extensions: ["*.psd"] },
  ];
  for (const profile of invalid)
    expect(ProjectAppLaunchProfileSchema.safeParse(profile).success).toBe(false);
});
