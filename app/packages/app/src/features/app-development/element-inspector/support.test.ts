import { describe, expect, it } from "vitest";
import {
  ELEMENT_INSPECTOR_UNSUPPORTED_CODE,
  ELEMENT_INSPECTOR_UNSUPPORTED_MESSAGE,
  resolveElementInspectorSupport,
  type ElementInspectorSurface,
} from "./support";

describe("element inspector transport support", () => {
  it("supports an Electron resident webview that is not a private remote viewer", () => {
    const support = resolveElementInspectorSupport({
      runtime: "electron",
      hasGuest: true,
      privateRemote: false,
    });
    expect(support).toEqual({ supported: true, transport: "electron-webview" });
  });

  it("degrades the web sandboxed iframe with an explicit reason", () => {
    const support = resolveElementInspectorSupport({
      runtime: "web",
      hasGuest: true,
      privateRemote: false,
    });
    expect(support.supported).toBe(false);
    expect(support).toMatchObject({
      transport: "sandboxed-iframe",
      code: ELEMENT_INSPECTOR_UNSUPPORTED_CODE,
      message: ELEMENT_INSPECTOR_UNSUPPORTED_MESSAGE,
    });
  });

  it("degrades the native viewer and the admitted private viewer", () => {
    expect(
      resolveElementInspectorSupport({ runtime: "native", hasGuest: true, privateRemote: false }),
    ).toMatchObject({ supported: false, transport: "native-webview" });
    expect(
      resolveElementInspectorSupport({ runtime: "electron", hasGuest: true, privateRemote: true }),
    ).toMatchObject({ supported: false, transport: "private-viewer" });
  });

  it("degrades an Electron surface with no mounted guest", () => {
    expect(
      resolveElementInspectorSupport({
        runtime: "electron",
        hasGuest: false,
        privateRemote: false,
      }),
    ).toMatchObject({ supported: false, transport: "none" });
  });

  it("never reports support without a cooperating transport", () => {
    const surfaces: ElementInspectorSurface[] = [
      { runtime: "electron", hasGuest: false, privateRemote: false },
      { runtime: "electron", hasGuest: false, privateRemote: true },
      { runtime: "web", hasGuest: true, privateRemote: true },
      { runtime: "native", hasGuest: false, privateRemote: true },
    ];
    for (const surface of surfaces) {
      expect(resolveElementInspectorSupport(surface).supported).toBe(false);
    }
  });
});
