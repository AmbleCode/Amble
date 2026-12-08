/**
 * @vitest-environment jsdom
 */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDesktopOpenTargets } from "@/workspace/desktop-open-targets";
import { OpenInFileManagerMenuItem } from "./menu-item";

const localDeviceState = vi.hoisted(() => ({ value: true }));

vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  getIsElectron: () => true,
}));

vi.mock("@/contexts/toast-context", () => ({
  useToast: () => ({ error: vi.fn() }),
}));

vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: () => localDeviceState.value,
}));

vi.mock("@/workspace/desktop-open-targets", () => ({
  useDesktopOpenTargets: vi.fn(),
  openDesktopTarget: vi.fn(async () => {}),
}));

vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenuItem: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
}));

vi.mock("@/components/ui/context-menu", () => ({
  ContextMenuItem: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
}));

const useDesktopOpenTargetsMock = vi.mocked(useDesktopOpenTargets);

const FILE_MANAGER_TARGET = {
  id: "explorer",
  label: "Explorer",
  kind: "file-manager" as const,
  icon: { kind: "symbol" as const, name: "folder" as const },
};

function renderItem(serverId: string) {
  return render(
    <OpenInFileManagerMenuItem
      path="/Users/test/project"
      serverId={serverId}
      testID="open-folder"
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localDeviceState.value = true;
  useDesktopOpenTargetsMock.mockReturnValue({ targets: [FILE_MANAGER_TARGET], isAvailable: true });
});

afterEach(cleanup);

describe("OpenInFileManagerMenuItem", () => {
  it("reveals the path when the owning host is the local device", () => {
    const { getByTestId } = renderItem("server-1");

    expect(getByTestId("open-folder")).toBeTruthy();
    expect(useDesktopOpenTargetsMock).toHaveBeenCalledWith({ isLocalExecution: true });
  });

  it("hides the reveal when the path belongs to a non-local host", () => {
    localDeviceState.value = false;

    const { queryByTestId } = renderItem("remote-server");

    expect(queryByTestId("open-folder")).toBeNull();
    expect(useDesktopOpenTargetsMock).toHaveBeenCalledWith({ isLocalExecution: false });
  });
});
