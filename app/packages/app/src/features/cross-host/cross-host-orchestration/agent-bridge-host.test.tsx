// @vitest-environment jsdom
import { createElement } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const start = vi.fn();
vi.mock("./agent-bridge", () => ({ startDesktopCrossHostAgentBridge: () => start() }));

import { CrossHostAgentBridgeHost } from "./agent-bridge-host";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("CrossHostAgentBridgeHost", () => {
  afterEach(() => start.mockReset());

  it("starts the responder once and stops it on unmount", async () => {
    const stop = vi.fn();
    start.mockResolvedValue(stop);
    const root = createRoot(document.createElement("div"));
    await act(async () => {
      root.render(createElement(CrossHostAgentBridgeHost));
    });
    expect(start).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
    await act(async () => {
      root.unmount();
    });
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("stops a registration that finishes after the app shell unmounted", async () => {
    const stop = vi.fn();
    let resolve: (dispose: () => void) => void = () => undefined;
    start.mockReturnValue(new Promise<() => void>((r) => (resolve = r)));
    const root = createRoot(document.createElement("div"));
    await act(async () => {
      root.render(createElement(CrossHostAgentBridgeHost));
    });
    await act(async () => {
      root.unmount();
    });
    await act(async () => {
      resolve(stop);
    });
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("does not throw when starting fails", async () => {
    start.mockRejectedValue(new Error("no desktop"));
    const root = createRoot(document.createElement("div"));
    await act(async () => {
      root.render(createElement(CrossHostAgentBridgeHost));
    });
    await act(async () => {
      root.unmount();
    });
    expect(start).toHaveBeenCalledTimes(1);
  });
});
