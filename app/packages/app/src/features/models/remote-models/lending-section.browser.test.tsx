import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ModelLendingSection } from "./lending-section";
import { confirmDialog } from "@/utils/confirm-dialog";

const fixture = vi.hoisted(() => {
  const state = {
    active: [
      {
        requestId: "one",
        principalId: "dev",
        principalLabel: "Alexandra with a very long computer name",
        provider: "opencode",
        model: "Long model label",
        startedAt: new Date().toISOString(),
      },
    ] as unknown[],
    firstHistory: [
      {
        requestId: "old",
        principalId: "dev",
        principalLabel: "Alexandra",
        provider: "opencode",
        model: "Model A",
        startedAt: "2026-09-28T10:00:00.000Z",
        endedAt: "2026-09-28T10:01:00.000Z",
        outcome: "completed",
        inputTokens: 12,
      },
    ] as unknown[],
  };
  const activity = vi.fn(async (input?: { historyCursor?: string }) =>
    input?.historyCursor
      ? {
          active: state.active,
          history: [
            {
              requestId: "older",
              principalId: "dev",
              principalLabel: "Alexandra",
              provider: "opencode",
              model: "Model B",
              startedAt: "2026-09-27T10:00:00.000Z",
              endedAt: "2026-09-27T10:01:00.000Z",
              outcome: "REMOTE_MODEL_BUSY",
            },
          ],
          nextCursor: undefined,
        }
      : { active: state.active, history: state.firstHistory, nextCursor: "next" },
  );
  const stop = vi.fn(async () => ({ stopped: 1 }));
  const client = { remoteModels: { lending: { activity, stop } } };
  return { state, activity, stop, client };
});

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeClient: () => fixture.client,
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: vi.fn(async () => true) }));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
    accessibilityLabel,
    disabled,
  }: {
    children: React.ReactNode;
    onPress?: () => void;
    testID?: string;
    accessibilityLabel?: string;
    disabled?: boolean;
  }) => (
    <button
      type="button"
      data-testid={testID}
      aria-label={accessibilityLabel}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));

beforeEach(() => {
  fixture.state.active = [
    {
      requestId: "one",
      principalId: "dev",
      principalLabel: "Alexandra with a very long computer name",
      provider: "opencode",
      model: "Long model label",
      startedAt: new Date().toISOString(),
    },
  ];
  fixture.state.firstHistory = [
    {
      requestId: "old",
      principalId: "dev",
      principalLabel: "Alexandra",
      provider: "opencode",
      model: "Model A",
      startedAt: "2026-09-28T10:00:00.000Z",
      endedAt: "2026-09-28T10:01:00.000Z",
      outcome: "completed",
      inputTokens: 12,
    },
  ];
  fixture.activity.mockClear();
  fixture.stop.mockClear();
  vi.mocked(confirmDialog).mockClear();
});
afterEach(() => cleanup());

describe("lender model activity", () => {
  test("warns about provider restrictions", async () => {
    const view = render(<ModelLendingSection serverId="lender" />);
    await waitFor(() => expect(view.getByTestId("lending-restrictions-warning")).toBeTruthy());
  });

  test("offers no Developer grant, limit or save controls", async () => {
    const view = render(<ModelLendingSection serverId="lender" />);
    await waitFor(() =>
      expect(
        view.getByText("You and your other computers can always use every model."),
      ).toBeTruthy(),
    );
    expect(view.queryByTestId("lending-grant")).toBeNull();
    expect(view.queryByTestId("lending-limits")).toBeNull();
    expect(view.queryByTestId("lending-save")).toBeNull();
    expect(view.queryByTestId("lending-choose-models")).toBeNull();
    expect(view.getByText("In use now")).toBeTruthy();
    expect(view.getByText("History")).toBeTruthy();
  });

  test("shows the saved key name instead of the opaque provider ID", async () => {
    fixture.state.active = [
      {
        requestId: "key",
        principalId: "dev",
        principalLabel: "Alexandra",
        provider: "direct-key-1e04683a2a31b8d2c3e79a4b",
        providerLabel: "Full - Exampleaccount1",
        model: "deepseek-v4.1-flash",
        startedAt: new Date().toISOString(),
      },
    ];
    fixture.state.firstHistory = [
      {
        requestId: "old-key",
        principalId: "dev",
        principalLabel: "Alexandra",
        provider: "direct-key-1e04683a2a31b8d2c3e79a4b",
        providerLabel: "Full - Exampleaccount1",
        model: "deepseek-v4.1-flash",
        startedAt: "2026-09-28T10:00:00.000Z",
        endedAt: "2026-09-28T10:01:00.000Z",
        outcome: "completed",
      },
    ];
    const view = render(<ModelLendingSection serverId="lender" />);
    await waitFor(() =>
      expect(view.getAllByText(/Full - Exampleaccount1/).length).toBeGreaterThan(0),
    );
    expect(view.queryByText(/direct-key-1e04683a2a31b8d2c3e79a4b/)).toBeNull();
  });

  test("stops only after confirmation and pages history", async () => {
    const view = render(<ModelLendingSection serverId="lender" />);
    await waitFor(() => expect(view.getByText("In use now")).toBeTruthy());
    vi.mocked(confirmDialog).mockResolvedValueOnce(false);
    fireEvent.click(view.getByText("Stop"));
    await waitFor(() =>
      expect(confirmDialog).toHaveBeenCalledWith({
        title: "Stop Alexandra with a very long computer name's current requests?",
        message: "Their access stays on.",
        confirmLabel: "Stop requests",
        destructive: true,
      }),
    );
    expect(fixture.stop).not.toHaveBeenCalled();
    fireEvent.click(view.getByText("Stop"));
    await waitFor(() => expect(fixture.stop).toHaveBeenCalledWith("dev"));
    fireEvent.click(view.getByTestId("lending-history-toggle"));
    expect(view.getByText(/12 input tokens/)).toBeTruthy();
    fireEvent.click(view.getByTestId("lending-load-more"));
    await waitFor(() => expect(view.getByText(/Model B/)).toBeTruthy());
  });

  test("shows true empty states", async () => {
    fixture.state.active = [];
    fixture.state.firstHistory = [];
    const view = render(<ModelLendingSection serverId="lender" />);
    await waitFor(() =>
      expect(view.getByText("No one is using this computer's models right now.")).toBeTruthy(),
    );
    fireEvent.click(view.getByTestId("lending-history-toggle"));
    expect(view.getByText("No model requests recorded yet.")).toBeTruthy();
  });
});
