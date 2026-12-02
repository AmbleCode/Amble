/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const fixture = vi.hoisted(() => ({ callbacks: {} as Record<string, () => void> }));
vi.mock("react-native-webview", () => ({
  WebView: (props: Record<string, unknown>) => {
    fixture.callbacks = props as Record<string, () => void>;
    return <div data-testid="native-player" />;
  },
}));

// Import the actual native implementation, not the .web player chosen by Vite.
const { LocalVideoViewer } = await vi.importActual<typeof import("./viewer")>("./viewer.tsx");

afterEach(cleanup);

for (const event of [
  "onError",
  "onHttpError",
  "onContentProcessDidTerminate",
  "onRenderProcessGone",
]) {
  test(`${event} replaces a failed native player with actionable feedback`, () => {
    render(<LocalVideoViewer uri="http://127.0.0.1/first" label="First video" />);
    // Fire a native callback rather than an HTML video error; a failed WebView
    // cannot display the error paragraph inside its own document.
    const callback = fixture.callbacks[event];
    render(
      <button type="button" onClick={callback}>
        Fail native player
      </button>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Fail native player" }));
    expect(screen.queryByTestId("native-player")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Reopen it to reconnect");
    expect(screen.getByRole("alert").textContent).toContain("VIDEO_PLAYBACK_FAILED");
  });
}

test("changing the source clears its failure and ignores the previous native view", () => {
  const view = render(<LocalVideoViewer uri="http://127.0.0.1/first" label="First video" />);
  const oldFailure = fixture.callbacks.onError;
  render(
    <button type="button" onClick={oldFailure}>
      Fail old player
    </button>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Fail old player" }));
  expect(screen.getByRole("alert")).toBeTruthy();
  view.rerender(<LocalVideoViewer uri="http://127.0.0.1/second" label="Second video" />);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByTestId("native-player")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Fail old player" }));
  expect(screen.queryByRole("alert")).toBeNull();
});
