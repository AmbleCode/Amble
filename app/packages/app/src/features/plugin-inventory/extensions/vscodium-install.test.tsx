/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { VscodiumInstall } from "./vscodium-install";

const refresh = vi.hoisted(() => vi.fn(async () => true));
vi.mock("./vscodium-availability", () => ({ refreshVscodiumIdeAvailability: refresh }));
vi.mock("@/desktop/host", () => ({ getDesktopHost: () => null }));
vi.mock("@/features/host-presence/host-distribution", () => ({
  isMacAppStoreDesktop: () => false,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    testID,
  }: {
    children: React.ReactNode;
    onPress(): void;
    disabled?: boolean;
    testID?: string;
  }) => (
    <button type="button" disabled={disabled} onClick={onPress} data-testid={testID}>
      {children}
    </button>
  ),
}));

type Bridge = NonNullable<React.ComponentProps<typeof VscodiumInstall>["bridge"]>;
type Snapshot = Awaited<ReturnType<Bridge["vscodium"]>>;

function fakeBridge() {
  let snapshot: Snapshot = {
    id: "vscodium",
    version: "1.0.0",
    phase: "available",
    installed: false,
    downloadedBytes: 0,
    downloadBytes: 100 * 1024 ** 2,
  };
  const actions: string[] = [];
  const bridge = {
    vscodium: async ({ action }: { action: string }) => {
      actions.push(action);
      if (action === "install") snapshot = { ...snapshot, phase: "confirming" };
      return snapshot;
    },
  } as unknown as Bridge;
  return {
    bridge,
    actions,
    advance: (patch: Partial<Snapshot>) => {
      snapshot = { ...snapshot, ...patch };
    },
  };
}

const tick = () => act(() => vi.advanceTimersByTimeAsync(1000));
const download = () => screen.getByTestId("vscodium-ide-download") as HTMLButtonElement;

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("downloads the IDE from the panel and reports when it is ready", async () => {
  const fake = fakeBridge();
  render(<VscodiumInstall bridge={fake.bridge} />);
  await tick();
  expect(download().textContent).toContain("100 MB");

  await act(async () => fireEvent.click(download()));
  expect(fake.actions).toContain("install");
  expect(download().disabled).toBe(true);

  fake.advance({ phase: "downloading", downloadedBytes: 50 * 1024 ** 2 });
  await tick();
  expect(screen.getByText(/50%/)).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByTestId("vscodium-ide-cancel")));
  expect(fake.actions).toContain("cancel");
  expect(refresh).not.toHaveBeenCalled();

  fake.advance({ phase: "installed", installed: true });
  await tick();
  expect(refresh).toHaveBeenCalledWith(true);
});

test("a failed download can be tried again", async () => {
  const fake = fakeBridge();
  fake.advance({ phase: "failed", code: "TOOL_RUNTIME_SETUP" });
  render(<VscodiumInstall bridge={fake.bridge} />);
  await tick();
  expect(screen.getByText("Could not download the IDE. Try again.")).toBeTruthy();
  expect(download().disabled).toBe(false);
});
