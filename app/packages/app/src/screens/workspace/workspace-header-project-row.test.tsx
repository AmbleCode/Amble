/**
 * @vitest-environment jsdom
 */
import { act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import type { HostBadgeModel } from "@/hosts/appearance";
import type { ExecutionLocation } from "@/features/agent-session/execution-location/derive";
import type { ReactNode } from "react";
import { WorkspaceHeaderProjectRow } from "./workspace-header-project-row";

vi.hoisted(() => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
});

const state = vi.hoisted(() => ({
  compact: true,
  badges: new Map<string, unknown>(),
  location: null as ExecutionLocation | null,
}));

vi.mock("@/constants/layout", () => ({
  useIsCompactFormFactor: () => state.compact,
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [{ serverId: "srv-1", label: "Main PC" }],
}));

vi.mock("@/types/host-connection", () => ({
  hostDisplayName: () => "Main PC",
}));

vi.mock("@/hosts/use-host-badges", () => ({
  useHostBadges: () => state.badges,
}));

vi.mock("@/hosts/host-badge", () => ({
  HostBadge: ({ badge }: { badge: HostBadgeModel }) => (
    <span data-testid="host-badge">{badge.label}</span>
  ),
}));

vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/features/agent-session/execution-location", () => ({
  useExecutionLocation: () => state.location,
  ExecutionLocationBadge: () => (state.location ? <span data-testid="execution-location" /> : null),
}));

let root: Root | null = null;
let host: HTMLElement | null = null;

function render() {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <WorkspaceHeaderProjectRow
        subtitle="Main release workspace"
        isSubtitleDistinct
        serverId="srv-1"
      />,
    ),
  );
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
  state.compact = true;
  state.badges = new Map();
  state.location = null;
});

describe("WorkspaceHeaderProjectRow", () => {
  it("keeps only the host badge on compact so the computer is named once", () => {
    state.compact = true;
    state.badges = new Map([
      ["srv-1", { serverId: "srv-1", label: "Main PC", showLabel: true, color: "none" }],
    ]);
    state.location = { kind: "remote", name: "Main PC" };
    render();
    expect(host!.querySelector('[data-testid="host-badge"]')?.textContent).toBe("Main PC");
    expect(host!.querySelector('[data-testid="execution-location"]')).toBeNull();
  });

  it("keeps the location when a compact host hides its own badge", () => {
    state.compact = true;
    state.badges = new Map();
    state.location = { kind: "remote", name: "Main PC" };
    render();
    expect(host!.querySelector('[data-testid="host-badge"]')).toBeNull();
    expect(host!.querySelector('[data-testid="execution-location"]')).not.toBeNull();
  });

  it("still shows the location on wide, where no host badge is drawn", () => {
    state.compact = false;
    state.badges = new Map();
    state.location = { kind: "local" };
    render();
    expect(host!.querySelector('[data-testid="execution-location"]')).not.toBeNull();
  });
});
