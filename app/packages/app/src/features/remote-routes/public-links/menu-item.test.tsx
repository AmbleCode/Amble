/** @vitest-environment jsdom */
import React, { type ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PublicLinkMenuItem } from "./menu-item";
import { closePublicLinkSheet, usePublicLinkTarget } from "./target";

const fixture = vi.hoisted(() => ({ local: true, bridge: true }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenuItem: ({
    children,
    onSelect,
    testID,
  }: {
    children?: ReactNode;
    onSelect(): void;
    testID?: string;
  }) => (
    <button type="button" data-testid={testID} onClick={onSelect}>
      {children}
    </button>
  ),
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({ useIsLocalDaemon: () => fixture.local }));
vi.mock("@/desktop/electron/host", () => ({
  getElectronHost: () => (fixture.bridge ? { remoteOwner: { publicLinks: () => {} } } : null),
}));

beforeEach(() => {
  fixture.local = true;
  fixture.bridge = true;
});
afterEach(() => {
  cleanup();
  closePublicLinkSheet();
});

const target = { serverId: "host", workspaceId: "workspace", scriptName: "web" };

it("opens the public link controls for the service on its own computer", () => {
  render(<PublicLinkMenuItem {...target} />);
  fireEvent.click(screen.getByTestId("workspace-script-web-public-link"));
  expect(usePublicLinkTarget.getState().target).toEqual(target);
});

it.each([
  ["another computer", false, true],
  ["an app without the local owner bridge", true, false],
])("offers nothing for %s", (_name, local, bridge) => {
  fixture.local = local;
  fixture.bridge = bridge;
  render(<PublicLinkMenuItem {...target} />);
  expect(screen.queryByTestId("workspace-script-web-public-link")).toBeNull();
});
