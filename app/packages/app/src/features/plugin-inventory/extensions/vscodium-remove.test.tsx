/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { VscodiumRemove } from "./vscodium-remove";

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
    testID,
  }: {
    children: React.ReactNode;
    onPress(): void;
    testID?: string;
  }) => (
    <button type="button" onClick={onPress} data-testid={testID}>
      {children}
    </button>
  ),
}));

type Bridge = NonNullable<React.ComponentProps<typeof VscodiumRemove>["bridge"]>;
type Snapshot = Awaited<ReturnType<Bridge["vscodium"]>>;

function fakeBridge(initial: Partial<Snapshot>) {
  let snapshot = { phase: "installed", installed: true, ...initial } as Snapshot;
  const actions: string[] = [];
  const bridge = {
    vscodium: async ({ action }: { action: string }) => {
      actions.push(action);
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

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("offers nothing while the IDE is not installed", async () => {
  const fake = fakeBridge({ phase: "available", installed: false });
  render(<VscodiumRemove bridge={fake.bridge} />);
  await tick();
  expect(screen.queryByTestId("vscodium-ide-remove")).toBeNull();
  expect(new Set(fake.actions)).toEqual(new Set(["get"]));
});

test("explains a refusal, then hides once the IDE is removed", async () => {
  const fake = fakeBridge({});
  render(<VscodiumRemove bridge={fake.bridge} />);
  await tick();
  fake.advance({ code: "IDE_IN_USE" });
  await act(async () => fireEvent.click(screen.getByTestId("vscodium-ide-remove")));
  expect(fake.actions).toContain("remove");
  expect(
    screen.getByText("The IDE is in use. Quit and reopen Amble, then try again."),
  ).toBeTruthy();

  fake.advance({ phase: "available", installed: false, code: undefined });
  await tick();
  expect(screen.queryByTestId("vscodium-ide-remove")).toBeNull();
  expect(refresh).toHaveBeenCalledWith(true);
});
