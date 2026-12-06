// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerStartupRecovery } from "./startup-recovery";

const native = vi.hoisted(() => ({ registerRootComponent: vi.fn(), hide: vi.fn() }));

vi.mock("expo", () => ({ registerRootComponent: native.registerRootComponent }));
vi.mock("expo-splash-screen", () => ({ hide: native.hide }));
vi.mock("react-native", async () => {
  const ReactModule = await import("react");
  return {
    View: ({
      children,
      onLayout,
      testID,
    }: ReactModule.PropsWithChildren<{ onLayout?: () => void; testID?: string }>) => {
      ReactModule.useEffect(() => onLayout?.(), [onLayout]);
      return ReactModule.createElement("div", { "data-testid": testID }, children);
    },
    Text: ({ children }: ReactModule.PropsWithChildren) =>
      ReactModule.createElement("span", null, children),
  };
});

afterEach(() => {
  native.hide.mockReset();
  native.registerRootComponent.mockReset();
  vi.unstubAllGlobals();
});

describe("startup recovery", () => {
  it("registers an independent root, shows the failed stage and hides the native splash", () => {
    const dom = new JSDOM("<!doctype html><html><body></body></html>");
    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const root = createRoot(document.body.appendChild(document.createElement("div")));

    registerStartupRecovery(
      "app-root-module",
      new TypeError("Cannot read properties of undefined"),
    );
    expect(native.registerRootComponent).toHaveBeenCalledOnce();
    const Recovery = native.registerRootComponent.mock.calls[0]?.[0] as React.ComponentType;
    act(() => root.render(React.createElement(Recovery)));

    expect(document.querySelector('[data-testid="startup-recovery"]')?.textContent).toContain(
      "CLIENT_FATAL_ERROR · app-root-module",
    );
    expect(document.querySelector('[data-testid="startup-recovery"]')?.textContent).toContain(
      "TypeError: Cannot read properties of undefined",
    );
    expect(native.hide).toHaveBeenCalled();
    act(() => root.unmount());
  });
});
