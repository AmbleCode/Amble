/** @vitest-environment jsdom */
import React from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { HostConnectionStatusLine } from "./host-connection-status-line";

beforeEach(() => {
  vi.stubGlobal("React", React);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

import { afterEach } from "vitest";

test("renders a connected local host as Local · Connected", () => {
  const view = render(
    <HostConnectionStatusLine presentation={{ scope: "local", state: "connected" }} />,
  );
  expect(view.getByText("Local · Connected")).toBeTruthy();
});

test("renders an offline remote host as Remote · Offline", () => {
  const view = render(
    <HostConnectionStatusLine presentation={{ scope: "remote", state: "offline" }} />,
  );
  expect(view.getByText("Remote · Offline")).toBeTruthy();
});

test("renders a connecting remote host as Remote · Connecting", () => {
  const view = render(
    <HostConnectionStatusLine presentation={{ scope: "remote", state: "connecting" }} />,
  );
  expect(view.getByText("Remote · Connecting")).toBeTruthy();
});

test("renders only the state when the scope is unknown", () => {
  const view = render(
    <HostConnectionStatusLine presentation={{ scope: null, state: "offline" }} />,
  );
  expect(view.getByText("Offline")).toBeTruthy();
});
