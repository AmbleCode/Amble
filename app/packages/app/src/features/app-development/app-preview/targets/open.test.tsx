/** @vitest-environment jsdom */
import React, { useCallback } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useRemoteAppOpener } from "./open";
import { openStudioPreview } from "../open-preview";

const fixture = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("react-native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native")>();
  return {
    ...actual,
    Platform: {
      ...actual.Platform,
      OS: "android",
      select: (choices: Record<string, unknown>) =>
        choices.android ?? choices.native ?? choices.default,
    },
  };
});
vi.mock("expo-router", () => ({ useRouter: () => ({ push: fixture.push }) }));
vi.mock("@/hooks/use-is-local-daemon", () => ({ useIsLocalDaemon: () => false }));
vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => true }));
vi.mock("@/constants/platform", () => ({ getIsElectron: () => false }));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeSnapshot: () => null }));
vi.mock("../open-preview", () => ({ openStudioPreview: vi.fn() }));
vi.mock("../starting-preview", () => ({ openStartingStudioPreview: vi.fn() }));

function Probe() {
  const open = useRemoteAppOpener("srv-host", "workspace-a");
  const handleClick = useCallback(
    () => open({ sourceId: "unity-my-game", kind: "unity-project", title: "My Game" }, true),
    [open],
  );
  return (
    <button type="button" onClick={handleClick}>
      open
    </button>
  );
}

afterEach(cleanup);

it("pushes the native viewer route with the opaque source", () => {
  fixture.push.mockClear();
  const { getByText } = render(<Probe />);
  getByText("open").click();
  expect(fixture.push).toHaveBeenCalledWith({
    pathname: "/viewer",
    params: {
      serverId: "srv-host",
      sourceId: "unity-my-game",
      title: "My Game",
      grant: "view",
    },
  });
  expect(openStudioPreview).not.toHaveBeenCalled();
});
