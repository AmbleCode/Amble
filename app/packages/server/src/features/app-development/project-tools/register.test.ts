import { expect, test, vi } from "vitest";
import { MutableDaemonConfigSchema, type MutableDaemonConfig } from "@getpaseo/protocol/messages";
import {
  registerProjectToolApp,
  supportsProjectToolRegistration,
  type ProjectToolRegistrationPorts,
} from "./register.js";

const app = { id: "installed-blender", name: "Blender", target: "C:/Apps/Blender.exe" };
const input = { appId: app.id, projectId: "project" };

function fixture() {
  let config = MutableDaemonConfigSchema.parse({
    providers: {},
    mcp: { injectIntoAgents: false },
    remoteDesktop: { enabled: true, streamApps: [], retainedSetting: "keep" },
  });
  let nextId = 0;
  const ports: ProjectToolRegistrationPorts = {
    allowed: vi.fn(() => true),
    getProject: vi.fn(async () => ({ rootPath: "C:/Projects/Work" })),
    listApps: vi.fn(async () => ({ supported: true, apps: [app] })),
    getConfig: () => config,
    patchConfig: vi.fn((patch) => {
      config = {
        ...config,
        remoteDesktop: { ...config.remoteDesktop!, ...patch.remoteDesktop },
      } as MutableDaemonConfig;
    }),
    createId: () => `${++nextId}`,
  };
  return {
    ports,
    read: () => config,
    replace: (next: MutableDaemonConfig) => {
      config = next;
    },
  };
}

test("atomically registers a catalog app for one project without launching or replacing unrelated settings", async () => {
  const f = fixture();
  const legacy = {
    id: "legacy",
    kind: "file" as const,
    targetRef: "C:/Other.exe",
    futureField: "retain",
    projectIds: ["other"],
  };
  f.replace({ ...f.read(), remoteDesktop: { ...f.read().remoteDesktop!, streamApps: [legacy] } });
  const result = await registerProjectToolApp(input, f.ports);
  expect(result).toEqual({ sourceId: "project-app-1" });
  expect(f.read().remoteDesktop).toMatchObject({ enabled: true, retainedSetting: "keep" });
  expect(f.read().remoteDesktop?.streamApps).toEqual([
    legacy,
    {
      id: result.sourceId,
      kind: "file",
      targetRef: app.target,
      displayLabel: "Blender",
      projectIds: [input.projectId],
      projectTool: "blender",
      projectLaunch: {
        target: "file",
        arguments: ["--disable-autoexec", "{file}"],
        extensions: [".blend"],
      },
    },
  ]);
  expect(await registerProjectToolApp(input, f.ports)).toEqual(result);
  expect(f.ports.patchConfig).toHaveBeenCalledTimes(1);
});

test("concurrent requests reuse the committed source and observe edits made while the catalog awaits", async () => {
  const f = fixture();
  let release!: () => void;
  const pendingCatalog = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.ports.listApps = async () => {
    await pendingCatalog;
    return { supported: true, apps: [app] };
  };
  const first = registerProjectToolApp(input, f.ports);
  const second = registerProjectToolApp(input, f.ports);
  await Promise.resolve();
  const latest = { id: "other", kind: "file" as const, targetRef: "C:/Other.exe", futureField: 42 };
  f.replace({ ...f.read(), remoteDesktop: { ...f.read().remoteDesktop!, streamApps: [latest] } });
  release();
  expect(await Promise.all([first, second])).toEqual([
    { sourceId: "project-app-1" },
    { sourceId: "project-app-1" },
  ]);
  expect(f.read().remoteDesktop?.streamApps[0]).toEqual(latest);
  expect(f.ports.patchConfig).toHaveBeenCalledTimes(1);
});

test("explicitly adds a browsed app only to the selected project's Remote Desktop apps without guessing document arguments", async () => {
  const f = fixture();
  const cad = { ...app, name: "FreeCAD", target: "C:/Apps/FreeCAD.exe" };
  f.ports.listApps = async () => ({ supported: true, apps: [cad] });
  await expect(registerProjectToolApp(input, f.ports)).rejects.toThrow("STREAM_UNAVAILABLE");
  expect(f.ports.patchConfig).not.toHaveBeenCalled();
  const result = await registerProjectToolApp({ ...input, applicationOnly: true }, f.ports);
  expect(f.read().remoteDesktop?.streamApps).toEqual([
    {
      id: result.sourceId,
      kind: "file",
      targetRef: cad.target,
      displayLabel: cad.name,
      projectIds: [input.projectId],
    },
  ]);
  expect(await registerProjectToolApp({ ...input, applicationOnly: true }, f.ports)).toEqual(
    result,
  );
  expect(f.ports.patchConfig).toHaveBeenCalledTimes(1);
  expect(
    await registerProjectToolApp({ ...input, projectId: "other", applicationOnly: true }, f.ports),
  ).toEqual({ sourceId: "project-app-2" });
  expect(f.read().remoteDesktop?.streamApps[0]?.projectIds).toEqual([input.projectId]);
});

test.each(["FreeCAD", "C:/Apps/FreeCAD.exe --script", "/usr/bin/freecad"])(
  "application-only registration rejects unsupported catalog target %s",
  async (target) => {
    const f = fixture();
    f.ports.listApps = async () => ({ supported: true, apps: [{ ...app, target }] });
    await expect(
      registerProjectToolApp({ ...input, applicationOnly: true }, f.ports),
    ).rejects.toThrow("STREAM_UNAVAILABLE");
    expect(f.ports.patchConfig).not.toHaveBeenCalled();
  },
);

test("registration never broadens another project's existing source assignment", async () => {
  const f = fixture();
  await registerProjectToolApp({ ...input, projectId: "other" }, f.ports);
  const previous = f.read().remoteDesktop?.streamApps[0];
  expect(await registerProjectToolApp(input, f.ports)).toEqual({ sourceId: "project-app-2" });
  expect(f.read().remoteDesktop?.streamApps[0]).toEqual(previous);
  expect(previous?.projectIds).toEqual(["other"]);
});

test("reuses an exact all-projects source without narrowing or duplicating its assignment", async () => {
  const f = fixture();
  await registerProjectToolApp(input, f.ports);
  const existing = f.read().remoteDesktop!.streamApps[0]!;
  const { projectIds: _assigned, ...global } = existing;
  f.replace({ ...f.read(), remoteDesktop: { ...f.read().remoteDesktop!, streamApps: [global] } });
  expect(await registerProjectToolApp({ ...input, projectId: "another" }, f.ports)).toEqual({
    sourceId: existing.id,
  });
  expect(f.read().remoteDesktop?.streamApps).toEqual([global]);
  expect(f.ports.patchConfig).toHaveBeenCalledTimes(1);
});

test("reused legacy saved ids return the Desktop registry's actual opaque source id", async () => {
  const f = fixture();
  await registerProjectToolApp(input, f.ports);
  const existing = { ...f.read().remoteDesktop!.streamApps[0]!, id: "editor.v1" };
  f.replace({ ...f.read(), remoteDesktop: { ...f.read().remoteDesktop!, streamApps: [existing] } });
  expect(await registerProjectToolApp(input, f.ports)).toEqual({
    sourceId: "app-e9351c5420dee47b",
  });
  expect(f.read().remoteDesktop?.streamApps).toEqual([existing]);
  expect(f.ports.patchConfig).toHaveBeenCalledTimes(1);
});

test("denies missing authority or project before catalog access and refuses unknown or unsupported apps", async () => {
  const denied = fixture();
  denied.ports.allowed = () => false;
  await expect(registerProjectToolApp(input, denied.ports)).rejects.toThrow("STREAM_ACCESS_DENIED");
  expect(denied.ports.listApps).not.toHaveBeenCalled();
  const missing = fixture();
  missing.ports.getProject = async () => null;
  await expect(registerProjectToolApp(input, missing.ports)).rejects.toThrow(
    "STREAM_ACCESS_DENIED",
  );
  expect(missing.ports.listApps).not.toHaveBeenCalled();
  for (const catalog of [
    { supported: false, apps: [app] },
    { supported: true, apps: [] },
    { supported: true, apps: [{ ...app, target: "C:/Apps/Unity Hub.exe" }] },
  ]) {
    const f = fixture();
    f.ports.listApps = async () => catalog;
    await expect(registerProjectToolApp(input, f.ports)).rejects.toThrow("STREAM_UNAVAILABLE");
    expect(f.ports.patchConfig).not.toHaveBeenCalled();
  }
});

test.each(["authority", "archive", "identity"])(
  "rechecks %s after asynchronous catalog resolution",
  async (change) => {
    const f = fixture();
    let current = true;
    f.ports.allowed = () => current;
    f.ports.listApps = async () => {
      if (change === "authority") current = false;
      else
        f.ports.getProject = async () => ({
          rootPath: change === "identity" ? "C:/Other" : "C:/Projects/Work",
          archivedAt: change === "archive" ? "now" : undefined,
        });
      return { supported: true, apps: [app] };
    };
    await expect(registerProjectToolApp(input, f.ports)).rejects.toThrow(
      change === "authority" ? "STREAM_ACCESS_DENIED" : "STREAM_REVOKED",
    );
    expect(f.ports.patchConfig).not.toHaveBeenCalled();
  },
);

test("capacity failure preserves saved apps and platform support excludes unsupported discovery targets", async () => {
  const f = fixture();
  const saved = Array.from({ length: 64 }, (_, index) => ({
    id: `saved-${index}`,
    kind: "file" as const,
    targetRef: `C:/Other${index}.exe`,
  }));
  f.replace({ ...f.read(), remoteDesktop: { ...f.read().remoteDesktop!, streamApps: saved } });
  await expect(registerProjectToolApp(input, f.ports)).rejects.toThrow("STREAM_UNAVAILABLE");
  expect(f.read().remoteDesktop?.streamApps).toEqual(saved);
  expect(f.ports.patchConfig).not.toHaveBeenCalled();
  expect(supportsProjectToolRegistration("linux")).toBe(false);
  expect(supportsProjectToolRegistration("win32")).toBe(true);
  expect(supportsProjectToolRegistration("darwin")).toBe(true);
});
