import { describe, expect, test, vi } from "vitest";
import { StreamSourceRegistry } from "./source-registry.js";
import { createCaptureTargetsResolver } from "./capture-targets.js";

describe("saved stream app catalog", () => {
  test("legacy saved identifiers keep the listed opaque identity through launch, capture and replacement", async () => {
    const app = { id: "editor.v1", kind: "file" as const, targetRef: "C:/Apps/Editor.exe" };
    let target: { rawSourceId: string } | null = null;
    const launch = vi.fn(async () => {});
    const registry = new StreamSourceRegistry(async () => target, undefined, undefined, {
      canLaunch: () => true,
      launch,
    });
    const sourceId = "app-e9351c5420dee47b";
    await registry.refresh([app]);
    expect(registry.list()[0]).toMatchObject({ sourceId, available: false, launchAvailable: true });
    expect(await registry.launch(sourceId)).toEqual({ status: "started" });
    expect(launch.mock.calls[0]?.[0]).toMatchObject({ id: app.id });
    target = { rawSourceId: "window:42:0" };
    await registry.refresh([app]);
    expect(registry.list()[0]).toMatchObject({ sourceId, available: true });
    expect(registry.resolveTarget(sourceId)).toEqual(target);
    expect(registry.resolveSource(sourceId)).toBe("window:42:0");
    expect(registry.has(sourceId)).toBe(true);
    target = null;
    await registry.refresh([{ ...app, targetRef: "C:/Apps/Replaced.exe" }]);
    expect(registry.resolveTarget(sourceId)).toBeNull();
    expect(registry.list()[0]?.available).toBe(false);
    await registry.refresh([{ ...app, id: "replacement", targetRef: "C:/Apps/Other.exe" }]);
    expect(registry.resolveTarget(sourceId)).toBeNull();
    expect(await registry.launch(sourceId)).toMatchObject({ status: "denied" });
    await registry.refresh([]);
    expect(registry.list()).toEqual([]);
    expect(registry.resolveTarget("replacement")).toBeNull();
    expect(await registry.launch(sourceId)).toMatchObject({ status: "denied" });
    registry.dispose();
  });

  test("screen identity and topology uncertainty retain precedence over a matching saved source", async () => {
    const registry = new StreamSourceRegistry(async () => ({ rawSourceId: "window:42:0" }));
    await registry.refresh([{ id: "editor.v1", kind: "file", targetRef: "C:/Apps/Editor.exe" }]);
    const sourceId = registry.list()[0]!.sourceId;
    registry.setDesktopScreens([
      {
        descriptor: { id: sourceId, label: "Display", width: 1920, height: 1080 },
        target: { rawSourceId: "screen:0:0" },
      },
    ]);
    expect(registry.resolveSource(sourceId)).toBe("screen:0:0");
    registry.invalidateDesktopScreens();
    expect(registry.resolveTarget(sourceId)).toBeNull();
    registry.setDesktopScreens([]);
    expect(registry.resolveSource(sourceId)).toBe("window:42:0");
    registry.dispose();
  });
  test("screen cadence survives registry copies and topology refresh", () => {
    const registry = new StreamSourceRegistry(async () => null);
    const descriptor = { id: "screen", label: "Display", width: 1920, height: 1080, refreshHz: 30 };
    const target = { rawSourceId: "screen:0:0", displayId: "42" };
    registry.setDesktopScreens([{ descriptor, target }]);
    const listed = registry.listDesktopScreens();
    expect(listed[0]?.refreshHz).toBe(30);
    listed[0]!.refreshHz = 120;
    expect(registry.listDesktopScreens()[0]?.refreshHz).toBe(30);
    registry.setDesktopScreens([{ descriptor: { ...descriptor, refreshHz: 60 }, target }]);
    expect(registry.listDesktopScreens()[0]?.refreshHz).toBe(60);
  });
  test("enumerates once per refresh, detects changed windows, and fails closed on discovery failure", async () => {
    const apps = [
      { id: "one", kind: "command" as const, targetRef: "Editor" },
      { id: "two", kind: "command" as const, targetRef: "Game" },
      { id: "closed", kind: "command" as const, targetRef: "Closed" },
    ];
    const listSources = vi.fn().mockResolvedValue([
      { id: "window:1:0", name: "Editor", iconPngDataUrl: "data:image/png;base64,bGl2ZQ==" },
      { id: "window:2:0", name: "Game" },
    ]);
    const single = vi.fn(async () => null);
    const registry = new StreamSourceRegistry(
      single,
      undefined,
      createCaptureTargetsResolver(listSources),
    );
    await registry.refresh(apps);
    expect(listSources).toHaveBeenCalledTimes(1);
    expect(single).not.toHaveBeenCalled();
    expect(registry.resolveSource("one")).toBe("window:1:0");
    expect(registry.resolveSource("two")).toBe("window:2:0");
    expect(registry.list()[2].available).toBe(false);

    listSources.mockResolvedValue([
      { id: "window:3:0", name: "Editor" },
      { id: "window:4:0", name: "Editor" },
      { id: "window:5:0", name: "Game" },
    ]);
    await registry.refresh(apps);
    expect(listSources).toHaveBeenCalledTimes(2);
    expect(registry.resolveSource("one")).toBeNull();
    expect(registry.resolveSource("two")).toBe("window:5:0");
    expect(registry.list()[0].iconPngDataUrl).toBe("data:image/png;base64,bGl2ZQ==");

    listSources.mockRejectedValue(new Error("capture unavailable"));
    await registry.refresh(apps);
    expect(registry.list()).toHaveLength(3);
    expect(registry.list().every((source) => !source.available)).toBe(true);
    expect(registry.resolveSource("two")).toBeNull();
    listSources.mockClear();
    await registry.refresh([]);
    expect(listSources).not.toHaveBeenCalled();
    expect(registry.list()).toEqual([]);
  });
  test("keeps closed apps and their installed icon while denying capture resolution", async () => {
    const registry = new StreamSourceRegistry(
      async () => null,
      async () => "data:image/png;base64,aGVsbG8=",
    );
    await registry.refresh([
      {
        id: "unity",
        kind: "file",
        targetRef: "C:/Program Files/Unity/Unity.exe",
        displayLabel: "Unity",
      },
    ]);
    expect(registry.list()).toEqual([
      {
        sourceId: "unity",
        kind: "file",
        title: "Unity",
        iconPngDataUrl: "data:image/png;base64,aGVsbG8=",
        available: false,
        controlAvailable: false,
      },
    ]);
    expect(registry.resolveTarget("unity")).toBeNull();
  });

  test("keeps screen ids stable while their targets are unconfirmed", () => {
    const registry = new StreamSourceRegistry(async () => null);
    const target = {
      rawSourceId: "screen:0:0",
      displayId: "42",
      screenBounds: { x: 100, y: 50, width: 1440, height: 900 },
    };
    registry.setDesktopScreens([
      {
        descriptor: { id: "desktop-screen-42", label: "Screen 1", width: 1440, height: 900 },
        target,
      },
    ]);
    expect(registry.resolveTarget("desktop-screen-42")).toEqual(target);
    expect(registry.desktopScreensUncertain()).toBe(false);

    const notified = vi.fn();
    const off = registry.onDesktopTopologyChange(notified);
    registry.invalidateDesktopScreens();

    // The id stays listed and openable; the mapping does not resolve.
    expect(registry.desktopScreensUncertain()).toBe(true);
    expect(registry.listDesktopScreens()).toEqual([
      { id: "desktop-screen-42", label: "Screen 1", width: 1440, height: 900 },
    ]);
    expect(registry.resolveTarget("desktop-screen-42")).toBeNull();
    expect(registry.resolveSource("desktop-screen-42")).toBeNull();
    expect(notified).toHaveBeenCalledTimes(1);

    // Repeating the invalidation must not re-notify.
    registry.invalidateDesktopScreens();
    expect(notified).toHaveBeenCalledTimes(1);

    registry.setDesktopScreens([
      {
        descriptor: { id: "desktop-screen-42", label: "Screen 1", width: 1920, height: 1080 },
        target: {
          rawSourceId: "screen:0:0",
          displayId: "42",
          screenBounds: { x: 200, y: 100, width: 2880, height: 1800 },
        },
      },
    ]);
    expect(registry.desktopScreensUncertain()).toBe(false);
    expect(registry.resolveTarget("desktop-screen-42")?.screenBounds).toEqual({
      x: 200,
      y: 100,
      width: 2880,
      height: 1800,
    });
    expect(notified).toHaveBeenCalledTimes(2);
    off();
    registry.invalidateDesktopScreens();
    expect(notified).toHaveBeenCalledTimes(2);
  });

  test("an unconfirmed screen target does not affect app source resolution", async () => {
    const registry = new StreamSourceRegistry(async () => ({ rawSourceId: "window:7:0" }));
    await registry.refresh([{ id: "app", kind: "command", targetRef: "app" }]);
    registry.setDesktopScreens([
      {
        descriptor: { id: "desktop-screen-42", label: "Screen 1", width: 1440, height: 900 },
        target: { rawSourceId: "screen:0:0", displayId: "42" },
      },
    ]);
    registry.invalidateDesktopScreens();
    expect(registry.resolveTarget("app")).toEqual({ rawSourceId: "window:7:0" });
    expect(registry.resolveTarget("desktop-screen-42")).toBeNull();
  });

  test("marks a matched window available and prefers its live icon", async () => {
    const registry = new StreamSourceRegistry(
      async () => ({ rawSourceId: "window:1:0", iconPngDataUrl: "data:image/png;base64,bGl2ZQ==" }),
      async () => "data:image/png;base64,c3RhbGU=",
    );
    await registry.refresh([{ id: "app", kind: "command", targetRef: "app" }]);
    expect(registry.list()[0]).toMatchObject({
      available: true,
      iconPngDataUrl: "data:image/png;base64,bGl2ZQ==",
    });
    expect(registry.resolveTarget("app")?.rawSourceId).toBe("window:1:0");
  });
});
