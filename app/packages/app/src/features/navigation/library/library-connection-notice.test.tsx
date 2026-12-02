/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { i18n } from "@/i18n/i18next";

vi.mock("@/components/ui/button", () => ({
  Button: ({
    onPress,
    testID,
    children,
  }: {
    onPress?: () => void;
    testID?: string;
    children?: React.ReactNode;
  }) => (
    <button type="button" data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeConnectionStatus: vi.fn(() => "offline"),
  useHostRuntimeLastError: vi.fn(() => null),
  useHostRuntimeIsInitialConnectionPending: vi.fn(() => false),
}));

import {
  useHostRuntimeConnectionStatus,
  useHostRuntimeIsInitialConnectionPending,
  useHostRuntimeLastError,
} from "@/runtime/host-runtime";
import { LibraryConnectionNotices, LibraryConnectionNotice } from "./library-connection-notice";

const statusMock = vi.mocked(useHostRuntimeConnectionStatus);
const errorMock = vi.mocked(useHostRuntimeLastError);
const pendingMock = vi.mocked(useHostRuntimeIsInitialConnectionPending);

const HOST = { serverId: "host-a", label: "WORKSTN-7K2Q9D4" };

beforeEach(async () => {
  await i18n.changeLanguage("en");
  statusMock.mockReturnValue("offline");
  errorMock.mockReturnValue(null);
  pendingMock.mockReturnValue(false);
});
afterEach(cleanup);

test.each(["offline", "error"] as const)(
  "withholds an initial %s warning until the runtime grace period ends",
  (status) => {
    statusMock.mockReturnValue(status);
    pendingMock.mockReturnValue(true);
    const props = {
      host: HOST,
      onRetry: vi.fn(),
      onReview: vi.fn(),
      onOpenDetails: vi.fn(),
      isRetrying: false,
    };
    const view = render(<LibraryConnectionNotice {...props} />);
    expect(view.queryByTestId("library-connection-notice-host-a")).toBeNull();
    pendingMock.mockReturnValue(false);
    view.rerender(<LibraryConnectionNotice {...props} />);
    expect(view.getByTestId("library-connection-notice-host-a")).toBeTruthy();
  },
);

test("renders nothing while the computer is online or still connecting", () => {
  for (const status of ["online", "connecting", "idle"] as const) {
    statusMock.mockReturnValue(status);
    const view = render(
      <LibraryConnectionNotice
        host={HOST}
        onRetry={vi.fn()}
        onReview={vi.fn()}
        onOpenDetails={vi.fn()}
        isRetrying={false}
      />,
    );
    expect(view.container.firstChild).toBeNull();
    cleanup();
  }
});

test("names the computer, repeats the real failure and offers the catalogued recovery", () => {
  statusMock.mockReturnValue("error");
  errorMock.mockReturnValue("OWNER_ADMISSION_DENIED");
  const onReview = vi.fn();
  const onRetry = vi.fn();
  const view = render(
    <LibraryConnectionNotices
      hosts={[HOST]}
      onRetry={onRetry}
      onReview={onReview}
      onOpenDetails={vi.fn()}
    />,
  );
  const notice = view.getByTestId("library-connection-notice-host-a");
  expect(notice.textContent).toContain("WORKSTN-7K2Q9D4 needs attention");
  expect(notice.textContent).toContain("The computer refused this connection");
  expect(notice.textContent).toContain("Projects on this computer are unavailable");
  // A pairing/access failure reviews the existing connection owner; it never claims to repair.
  expect(view.queryByTestId("library-connection-retry-host-a")).toBeNull();
  fireEvent.click(view.getByTestId("library-connection-review-host-a"));
  expect(onReview).toHaveBeenCalledWith("host-a");
  expect(onRetry).not.toHaveBeenCalled();
});

test("offers a real retry for a transport failure", () => {
  errorMock.mockReturnValue("PREVIEW_TRANSPORT_DISCONNECTED");
  const onRetry = vi.fn();
  const view = render(
    <LibraryConnectionNotices
      hosts={[HOST]}
      onRetry={onRetry}
      onReview={vi.fn()}
      onOpenDetails={vi.fn()}
    />,
  );
  expect(view.queryByTestId("library-connection-review-host-a")).toBeNull();
  fireEvent.click(view.getByTestId("library-connection-retry-host-a"));
  expect(onRetry).toHaveBeenCalledWith("host-a");
});

test("offers a retry when the computer is offline without a recorded failure", () => {
  const view = render(
    <LibraryConnectionNotices
      hosts={[HOST]}
      onRetry={vi.fn()}
      onReview={vi.fn()}
      onOpenDetails={vi.fn()}
    />,
  );
  expect(view.getByTestId("library-connection-retry-host-a")).toBeTruthy();
  expect(view.getByTestId("library-connection-details-host-a")).toBeTruthy();
  expect(view.queryByTestId("library-connection-review-host-a")).toBeNull();
});

test("keeps a copy-only failure to details alone", () => {
  errorMock.mockReturnValue("PREVIEW_INSTANCE_UNSUPPORTED");
  const view = render(
    <LibraryConnectionNotices
      hosts={[HOST]}
      onRetry={vi.fn()}
      onReview={vi.fn()}
      onOpenDetails={vi.fn()}
    />,
  );
  expect(view.queryByTestId("library-connection-retry-host-a")).toBeNull();
  expect(view.queryByTestId("library-connection-review-host-a")).toBeNull();
  expect(view.getByTestId("library-connection-details-host-a")).toBeTruthy();
});

test("shows the pending label while the retry it started is still running", () => {
  const view = render(
    <LibraryConnectionNotices
      hosts={[HOST]}
      onRetry={vi.fn()}
      onReview={vi.fn()}
      onOpenDetails={vi.fn()}
      retryingServerIds={new Set(["host-a"])}
    />,
  );
  expect(view.getByTestId("library-connection-retry-host-a").textContent).toContain("Retrying");
});
