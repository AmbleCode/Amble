/// <reference types="vite/client" />
import React, { act } from "react";
import { cleanup } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";

const bridge = vi.hoisted(() => ({
  vscodium: vi.fn(),
  vscodiumView: vi.fn(),
}));

vi.mock("@/desktop/host", async (original) => ({
  ...(await original<typeof import("@/desktop/host")>()),
  getDesktopHost: () => ({ extensions: bridge }),
}));
vi.mock("@/features/host-presence/host-distribution", async (original) => ({
  ...(await original<typeof import("@/features/host-presence/host-distribution")>()),
  isMacAppStoreDesktop: () => false,
}));
vi.mock("@/hooks/use-is-local-daemon", async (original) => ({
  ...(await original<typeof import("@/hooks/use-is-local-daemon")>()),
  useIsLocalDaemon: () => true,
}));
vi.mock("@/components/retained-panel", async (original) => ({
  ...(await original<typeof import("@/components/retained-panel")>()),
  useRetainedPanelActive: () => true,
}));
vi.mock("@/panels/pane-context", async (original) => ({
  ...(await original<typeof import("@/panels/pane-context")>()),
  usePaneContext: () => ({
    workspace: { serverId: "local", workspaceId: "w1" },
    target: { kind: "vscodium" },
  }),
}));
vi.mock("@/stores/session-store-hooks", async (original) => ({
  ...(await original<typeof import("@/stores/session-store-hooks")>()),
  useWorkspaceDirectory: () => "C:/work/project",
}));

import { vscodiumPanelRegistration } from "./vscodium-panel.electron";

const VscodiumPanel = vscodiumPanelRegistration.component as React.ComponentType;

afterEach(cleanup);
beforeAll(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));

test("a computer without the IDE offers its download from the VSCodium tab", async () => {
  let snapshot = {
    id: "vscodium",
    version: "1.135.06055",
    phase: "available",
    installed: false,
    downloadedBytes: 0,
    downloadBytes: 124 * 1024 ** 2,
  };
  bridge.vscodiumView.mockResolvedValue({ installed: false, running: false });
  bridge.vscodium.mockImplementation(async ({ action }: { action: string }) => {
    if (action === "install") snapshot = { ...snapshot, phase: "confirming" };
    return snapshot;
  });

  await act(async () => {
    render(<VscodiumPanel />);
  });

  await expect.element(page.getByText("VSCodium IDE is not installed")).toBeVisible();
  const download = page.getByTestId("vscodium-ide-download");
  await expect.element(download).toBeVisible();
  await expect.element(download).toHaveTextContent("124 MB");
  await act(async () => download.click());
  await vi.waitFor(() =>
    expect(bridge.vscodium).toHaveBeenCalledWith(expect.objectContaining({ action: "install" })),
  );
});
