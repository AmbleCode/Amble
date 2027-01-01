/**
 * @vitest-environment jsdom
 */
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HostProfile } from "@/types/host-connection";

const mocks = vi.hoisted(() => ({
  check: vi.fn(),
  repair: vi.fn(),
  snapshot: null as {
    connectionStatus: string;
    activeConnectionId: string | null;
    probeByConnectionId: Map<string, { status: string }>;
    lastError: string | null;
    authFailureReason: string | null;
  } | null,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/components/settings", () => ({
  SettingsRow: ({
    label,
    hint,
    error,
    children,
  }: {
    label: string;
    hint?: string;
    error?: string;
    children?: React.ReactNode;
  }) => (
    <div>
      <span>{label}</span>
      {hint ? <span>{hint}</span> : null}
      {error ? <span>{error}</span> : null}
      {children}
    </div>
  ),
}));

vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getSnapshot: () => mocks.snapshot,
  }),
}));

vi.mock("@/screens/settings/host-repair", () => ({
  repairHostConnection: (...args: unknown[]) => mocks.repair(...args),
}));

vi.mock("./run", () => ({
  runConnectionCheck: (...args: unknown[]) => mocks.check(...args),
}));

import { ConnectionCheckCard } from "./card";
import { clearKnownConnectedRoutes } from "./previous-routes";

const host = {
  serverId: "srv_auto",
  label: "Desk",
  preferredConnectionId: "c1",
  connections: [
    { id: "c1", type: "directTcp", endpoint: "10.0.0.2:6767" },
    { id: "c2", type: "directTcp", endpoint: "10.0.0.3:6767" },
  ],
} as HostProfile;

beforeEach(() => {
  clearKnownConnectedRoutes();
  mocks.check.mockReset();
  mocks.repair.mockReset();
  mocks.snapshot = {
    connectionStatus: "offline",
    activeConnectionId: null,
    probeByConnectionId: new Map(),
    lastError: null,
    authFailureReason: null,
  };
});

afterEach(cleanup);

describe("ConnectionCheckCard", () => {
  it("runs automatically on previously connected paths with no manual button", async () => {
    mocks.check.mockResolvedValue({
      reach: { status: "passed" },
      signIn: { status: "passed" },
      live: { status: "passed" },
    });
    render(<ConnectionCheckCard host={host} />);
    await waitFor(() => expect(mocks.check).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("host-page-connection-check-button")).toBeNull();
    expect(mocks.check.mock.calls[0]?.[0]?.connection?.id).toBe("c1");
    expect(mocks.repair).not.toHaveBeenCalled();
  });

  it("repairs only through previously connected paths without account re-enrollment", async () => {
    mocks.check
      .mockResolvedValueOnce({
        reach: { status: "failed", problem: "unreachable", detail: null },
        signIn: { status: "skipped" },
        live: { status: "skipped" },
      })
      .mockResolvedValueOnce({
        reach: { status: "passed" },
        signIn: { status: "passed" },
        live: { status: "passed" },
      });
    mocks.repair.mockResolvedValue({
      connected: true,
      routeKind: "tcp",
      routeDisplay: "10.0.0.2:6767",
      latencyMs: 5,
      failureCode: null,
      failureMessage: null,
      authFailureReason: null,
    });
    render(<ConnectionCheckCard host={host} />);
    await waitFor(() => expect(mocks.repair).toHaveBeenCalledTimes(1));
    expect(mocks.repair).toHaveBeenCalledWith("srv_auto", {
      onlyPreviousPaths: true,
      allowedConnectionIds: ["c1"],
      allowAccountReenroll: false,
    });
  });
});
