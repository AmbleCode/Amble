/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ScreenshotButton } from "./screenshot-button";
const mocks = vi.hoisted(() => ({
  attach: vi.fn(),
  capture: vi.fn(),
  show: vi.fn(),
  error: vi.fn(),
  workspaceId: "workspace",
  browserId: "app-viewport",
  active: true,
}));
vi.mock("@/components/retained-panel", () => ({ useRetainedPanelActive: () => mocks.active }));
vi.mock("./screenshot", () => ({ attachViewportScreenshot: mocks.attach }));
vi.mock("./screenshot-crop-sheet", () => ({
  ScreenshotCropSheet: ({
    dataUrl,
    onAttach,
    onCancel,
  }: {
    dataUrl: string | null;
    onAttach(dataUrl: string): void;
    onCancel(): void;
  }) => {
    const attach = React.useCallback(() => onAttach("data:image/jpeg;base64,Y3JvcA=="), [onAttach]);
    return dataUrl ? (
      <div data-testid="crop">
        <button type="button" onClick={attach}>
          Attach crop
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    ) : null;
  },
}));
vi.mock("@/panels/pane-context", () => ({
  usePaneContext: () => ({
    workspace: { serverId: "host", workspaceId: mocks.workspaceId },
    target: { kind: "browser", browserId: mocks.browserId },
  }),
}));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({ browser: { captureElement: mocks.capture } }),
}));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = {
    useToast: () => ({ show: mocks.show, error: mocks.error }),
  };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => false }));
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: React.PropsWithChildren) => children,
  TooltipTrigger: ({ children }: React.PropsWithChildren) => children,
  TooltipContent: () => null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    onLongPress,
    disabled,
  }: React.PropsWithChildren<{ onPress(): void; onLongPress(): void; disabled: boolean }>) => (
    <button type="button" onClick={onPress} onContextMenu={onLongPress} disabled={disabled}>
      {children}
    </button>
  ),
}));
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.clearAllMocks();
  mocks.workspaceId = "workspace";
  mocks.browserId = "app-viewport";
  mocks.active = true;
  mocks.attach.mockReset();
  mocks.capture.mockReset();
  mocks.capture.mockResolvedValue("data:image/png;base64,aW1hZ2U=");
});
afterEach(cleanup);
it("captures just this app's browser when the user requests a draft attachment", async () => {
  mocks.attach.mockImplementation(async (input) => {
    await input.capture();
    return { kind: "draft", draftId: "feedback" };
  });
  const view = render(<ScreenshotButton compact={false} />);
  expect(mocks.attach).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Screenshot" }));
  await waitFor(() =>
    expect(mocks.show).toHaveBeenCalledWith(
      "Screenshot attached. Describe the problem, then send when ready.",
    ),
  );
  expect(mocks.capture).toHaveBeenCalledWith("app-viewport");
});
it("shows capture failure and allows retry", async () => {
  mocks.attach
    .mockRejectedValueOnce(new Error("failed"))
    .mockResolvedValue({ kind: "draft", draftId: "feedback" });
  const view = render(<ScreenshotButton compact={false} />);
  fireEvent.click(view.getByRole("button", { name: "Screenshot" }));
  await waitFor(() => expect(mocks.error).toHaveBeenCalledTimes(1));
  fireEvent.click(view.getByRole("button", { name: "Screenshot" }));
  await waitFor(() => expect(mocks.show).toHaveBeenCalledTimes(1));
});
it("does not report an attachment when the scoped operation was retired", async () => {
  mocks.attach.mockResolvedValue(undefined);
  const view = render(<ScreenshotButton compact={false} />);
  fireEvent.click(view.getByRole("button", { name: "Screenshot" }));
  await waitFor(() => expect(mocks.attach).toHaveBeenCalledTimes(1));
  expect(mocks.show).not.toHaveBeenCalled();
});

it("holds the viewport for cropping and attaches only the confirmed crop", async () => {
  let attached: string | null = null;
  mocks.attach.mockImplementation(async (input) => {
    attached = await input.capture();
    return { kind: "draft", draftId: "feedback" };
  });
  const view = render(<ScreenshotButton compact={false} />);
  fireEvent.contextMenu(view.getByRole("button", { name: "Screenshot" }));
  await waitFor(() => expect(view.getByTestId("crop")).toBeTruthy());
  expect(mocks.attach).not.toHaveBeenCalled();
  expect(mocks.show).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Attach crop" }));
  await waitFor(() => expect(mocks.show).toHaveBeenCalledOnce());
  expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("app-viewport");
  expect(attached).toBe("data:image/jpeg;base64,Y3JvcA==");
  expect(view.queryByTestId("crop")).toBeNull();
});

it("cancels a crop without attaching an image or changing the draft", async () => {
  const view = render(<ScreenshotButton compact={false} />);
  fireEvent.contextMenu(view.getByRole("button", { name: "Screenshot" }));
  await waitFor(() => expect(view.getByTestId("crop")).toBeTruthy());
  fireEvent.click(view.getByRole("button", { name: "Cancel" }));
  expect(view.queryByTestId("crop")).toBeNull();
  expect(mocks.attach).not.toHaveBeenCalled();
  expect(mocks.show).not.toHaveBeenCalled();
});

it("allows another hold after a failed viewport capture", async () => {
  mocks.capture.mockResolvedValueOnce(null);
  const view = render(<ScreenshotButton compact={false} />);
  fireEvent.contextMenu(view.getByRole("button", { name: "Screenshot" }));
  await waitFor(() => expect(mocks.error).toHaveBeenCalledOnce());
  expect(view.queryByTestId("crop")).toBeNull();
  fireEvent.contextMenu(view.getByRole("button", { name: "Screenshot" }));
  await waitFor(() => expect(view.getByTestId("crop")).toBeTruthy());
  expect(mocks.attach).not.toHaveBeenCalled();
});

it.each(["workspace", "browser", "visibility", "unmount"])(
  "retires a pending crop when its %s changes, including leaving and returning",
  async (change) => {
    let resolve!: (value: string) => void;
    mocks.capture.mockReturnValueOnce(
      new Promise<string>((done) => {
        resolve = done;
      }),
    );
    const view = render(<ScreenshotButton compact={false} />);
    fireEvent.contextMenu(view.getByRole("button", { name: "Screenshot" }));
    if (change === "unmount") view.unmount();
    else {
      if (change === "workspace") mocks.workspaceId = "another-workspace";
      else if (change === "visibility") mocks.active = false;
      else mocks.browserId = "another-browser";
      view.rerender(<ScreenshotButton compact={false} />);
      mocks.workspaceId = "workspace";
      mocks.browserId = "app-viewport";
      mocks.active = true;
      view.rerender(<ScreenshotButton compact={false} />);
    }
    await act(async () => resolve("data:image/png;base64,aW1hZ2U="));
    expect(view.queryByTestId("crop")).toBeNull();
    expect(mocks.attach).not.toHaveBeenCalled();
    expect(mocks.show).not.toHaveBeenCalled();
    expect(mocks.error).not.toHaveBeenCalled();
  },
);

it("rejects duplicate capture requests while the viewport is pending", async () => {
  let resolve!: (value: string) => void;
  mocks.capture.mockReturnValueOnce(
    new Promise<string>((done) => {
      resolve = done;
    }),
  );
  const view = render(<ScreenshotButton compact={false} />);
  const button = view.getByRole("button", { name: "Screenshot" });
  fireEvent.contextMenu(button);
  fireEvent.contextMenu(button);
  fireEvent.click(button);
  expect(mocks.capture).toHaveBeenCalledOnce();
  expect(mocks.attach).not.toHaveBeenCalled();
  await act(async () => resolve("data:image/png;base64,aW1hZ2U="));
  expect(view.getByTestId("crop")).toBeTruthy();
});
