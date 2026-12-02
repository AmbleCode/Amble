import { describe, expect, test, vi } from "vitest";
import { createCaptureTargetResolver, matchCaptureTarget } from "./capture-targets.js";
import type { ConfiguredStreamApp } from "./source-registry.js";

function app(input: Partial<ConfiguredStreamApp> = {}): ConfiguredStreamApp {
  return {
    id: "unity-game",
    kind: "unity-project",
    targetRef: "C:/Projects/MyGame",
    ...input,
  };
}

const SOURCES = [
  { id: "window:12:0", name: "MyGame - Unity 6" },
  { id: "screen:0:0", name: "Entire Screen" },
];

describe("capture target matching", () => {
  test("matches an explicit Electron source id exactly", () => {
    const configured = app({ targetRef: "window:12:0" });
    expect(matchCaptureTarget(configured, SOURCES)).toEqual({
      rawSourceId: "window:12:0",
      label: "MyGame - Unity 6",
    });
  });

  test("retains only the matched window's bounded icon metadata", () => {
    const icon = "data:image/png;base64,aGVsbG8=";
    expect(
      matchCaptureTarget(app({ targetRef: "window:12:0" }), [
        { id: "window:12:0", name: "My Game", iconPngDataUrl: icon },
        {
          id: "window:13:0",
          name: "Sibling",
          iconPngDataUrl: "data:image/png;base64,c2libGluZw==",
        },
      ]),
    ).toEqual({ rawSourceId: "window:12:0", label: "My Game", iconPngDataUrl: icon });
  });

  test("matches the display label before the target basename", () => {
    const configured = app({ displayLabel: "Entire Screen" });
    expect(matchCaptureTarget(configured, SOURCES)).toEqual({
      rawSourceId: "screen:0:0",
      label: "Entire Screen",
    });
  });

  test("matches the target basename inside a window title", () => {
    expect(matchCaptureTarget(app(), SOURCES)).toEqual({
      rawSourceId: "window:12:0",
      label: "MyGame - Unity 6",
    });
    expect(matchCaptureTarget(app({ targetRef: "/home/me/projects/mygame/" }), SOURCES)).toEqual({
      rawSourceId: "window:12:0",
      label: "MyGame - Unity 6",
    });
  });

  test("does not leak a sibling source and fails closed on no match", () => {
    expect(matchCaptureTarget(app({ targetRef: "C:/Projects/Sibling" }), SOURCES)).toBeNull();
    expect(matchCaptureTarget(app({ targetRef: "   " }), SOURCES)).toBeNull();
  });

  test("never chooses the first of two windows with the same saved-app title", () => {
    expect(
      matchCaptureTarget(app({ displayLabel: "Editor" }), [
        { id: "window:1:0", name: "Editor" },
        { id: "window:2:0", name: "Editor" },
      ]),
    ).toBeNull();
    expect(
      matchCaptureTarget(app(), [
        { id: "window:1:0", name: "MyGame - Unity" },
        { id: "window:2:0", name: "MyGame - Editor" },
      ]),
    ).toBeNull();
  });

  test("the resolver lists sources per call and returns null for no match", async () => {
    const listSources = vi.fn(async () => SOURCES);
    const resolve = createCaptureTargetResolver(listSources);
    expect(await resolve(app())).toEqual({
      rawSourceId: "window:12:0",
      label: "MyGame - Unity 6",
    });
    expect(await resolve(app({ targetRef: "C:/Projects/Sibling" }))).toBeNull();
    expect(listSources).toHaveBeenCalledTimes(2);
  });
});
