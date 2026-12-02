import { expect, test } from "vitest";
import {
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
  ServerInfoStatusPayloadSchema,
} from "./messages.js";
import {
  matchInstalledProjectTool,
  isInstalledApplicationTarget,
  ProjectToolRegisterRequestSchema,
  ProjectToolRegisterResponseSchema,
} from "./project-tool-discovery.js";

test.each([
  ["Unity", "C:/Program Files/Unity/Editor/Unity.exe", "unity", "project"],
  ["Unity", "/Applications/Unity/Unity.app", "unity", "project"],
  ["Adobe Photoshop", "C:\\Program Files\\Adobe\\Photoshop.exe", "photoshop", "file"],
  [
    "Adobe Photoshop 2026",
    "/Applications/Adobe Photoshop 2026/Adobe Photoshop 2026.app",
    "photoshop",
    "file",
  ],
  ["Blender 4.4", "C:/Apps/blender.exe", "blender", "file"],
  ["Blender", "/Applications/Blender.app", "blender", "file"],
])(
  "matches installed %s at %s with the explicit built-in profile",
  (name, target, projectTool, kind) => {
    const result = matchInstalledProjectTool({ name, target });
    expect(result).toMatchObject({ projectTool, projectLaunch: { target: kind } });
    if (projectTool === "unity")
      expect(result?.projectLaunch.arguments).toEqual(["-projectPath", "{project}"]);
    if (projectTool === "photoshop")
      expect(result?.projectLaunch.extensions).toEqual([".psd", ".psb"]);
    if (projectTool === "blender")
      expect(result?.projectLaunch.arguments).toEqual(["--disable-autoexec", "{file}"]);
  },
);

test("ignores relative commands, Linux binaries, launchers, installers, variants and display-name guesses", () => {
  for (const [name, target] of [
    ["Unity Hub", "C:/Apps/Unity Hub.exe"],
    ["Unity Hub", "/Applications/Unity Hub.app"],
    ["Photoshop Elements", "C:/Apps/Photoshop.exe"],
    ["Adobe Photoshop Elements", "/Applications/Adobe Photoshop Elements.app"],
    ["Blender Installer", "C:/Apps/blender.exe"],
    ["Blender", "blender"],
    ["Blender", "/usr/bin/blender"],
    ["Blender", "C:/Apps/blender.exe --background"],
    ["Blender", "C:/Apps/blender.exe\0"],
    ["Blender", "C:/Apps/blender.lnk"],
    ["Unity", "C:/Apps/other.exe"],
    ["Photoshop", "/Applications/Other.app"],
    ["Blender", "C:/Apps/Blender.app"],
  ])
    expect(matchInstalledProjectTool({ name: name!, target: target! })).toBeNull();
  const first = matchInstalledProjectTool({
    name: "Blender",
    target: "/Applications/Blender.app",
  })!;
  first.projectLaunch.arguments.push("changed");
  expect(
    matchInstalledProjectTool({ name: "Blender", target: "/Applications/Blender.app" })
      ?.projectLaunch.arguments,
  ).toEqual(["--disable-autoexec", "{file}"]);
});

test("registration strictly accepts identities and returns only a saved opaque source", () => {
  const request = {
    type: "project.tools.register.request",
    requestId: "register",
    appId: "catalog-id",
    projectId: "project",
  };
  expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
  expect(SessionInboundMessageSchema.parse({ ...request, applicationOnly: true })).toEqual({
    ...request,
    applicationOnly: true,
  });
  for (const extra of [
    { target: "C:/arbitrary.exe" },
    { projectLaunch: {} },
    { arguments: ["--python"] },
    { applicationOnly: "true" },
    { applicationOnly: false },
  ])
    expect(ProjectToolRegisterRequestSchema.safeParse({ ...request, ...extra }).success).toBe(
      false,
    );
  const response = {
    type: "project.tools.register.response",
    payload: { requestId: "register", sourceId: "project-app-1" },
  };
  expect(SessionOutboundMessageSchema.parse(response)).toEqual(response);
  expect(
    ProjectToolRegisterResponseSchema.safeParse({
      ...response,
      payload: { ...response.payload, sourceId: "/private/path" },
    }).success,
  ).toBe(false);
  expect(
    ProjectToolRegisterResponseSchema.safeParse({
      ...response,
      payload: { ...response.payload, target: "private" },
    }).success,
  ).toBe(false);
  expect(
    ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "host",
      features: { projectToolDiscovery: true },
    }).features?.projectToolDiscovery,
  ).toBe(true);
  expect(
    ServerInfoStatusPayloadSchema.parse({ status: "server_info", serverId: "old" }).features
      ?.projectToolDiscovery,
  ).toBeUndefined();
});

test("explicit application-only browsing still rejects commands and non-native targets", () => {
  expect(isInstalledApplicationTarget("C:/Apps/FreeCAD.exe")).toBe(true);
  expect(isInstalledApplicationTarget("/Applications/FreeCAD.app")).toBe(true);
  for (const target of [
    "FreeCAD",
    "/usr/bin/freecad",
    "C:/Apps/freecad.exe --script",
    "C:/Apps/a.exe\0",
    "C:/Apps/a.app",
  ])
    expect(isInstalledApplicationTarget(target)).toBe(false);
});
