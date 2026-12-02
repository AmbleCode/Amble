/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import LocalPreviewRoute from "./local-preview";

vi.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect">{href}</div>,
}));

afterEach(cleanup);

test("saved folder-preview links return to Projects without requesting folder access", () => {
  const picker = vi.fn();
  vi.stubGlobal("showDirectoryPicker", picker);
  try {
    const view = render(<LocalPreviewRoute />);
    expect(view.getByTestId("redirect").textContent).toBe("/open-project");
    expect(picker).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
