/**
 * @vitest-environment jsdom
 */
import { act } from "@testing-library/react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import React from "react";
import { defaultHostAppearance } from "@/hosts/appearance";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore, type WorkspaceDescriptor } from "@/stores/session-store";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import { seedRuntimeWorkspaces } from "@/test/seed-session";
import type { HostProfile } from "@/types/host-connection";
import { useNewWorkspaceInitialContext } from "./initial-context";

vi.hoisted(() => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
});

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(undefined),
    removeItem: vi.fn().mockResolvedValue(undefined),
  },
}));

const KEPT_HOST = "host-kept";
const HIDDEN_HOST = "host-hidden";

function hostProfile(serverId: string): HostProfile {
  const now = "2026-09-01T00:00:00.000Z";
  return {
    serverId,
    label: serverId,
    hostname: null,
    platform: null,
    appearance: defaultHostAppearance(),
    lifecycle: {},
    connections: [],
    preferredConnectionId: null,
    createdAt: now,
    updatedAt: now,
  };
}

function workspace(projectId: string): WorkspaceDescriptor {
  return {
    id: `${projectId}-main`,
    projectId,
    projectDisplayName: projectId,
    projectRootPath: `/repo/${projectId}`,
    workspaceDirectory: `/repo/${projectId}/main`,
    projectKind: "git",
    workspaceKind: "local_checkout",
    name: "main",
    status: "done",
    statusEnteredAt: null,
    createdAt: null,
    lastUserMessageAt: null,
    archivingAt: null,
    diffStat: null,
    scripts: [],
  };
}

function setHostProfiles(hosts: HostProfile[]): void {
  (
    getHostRuntimeStore() as unknown as { setHostsAndSync: (hosts: HostProfile[]) => void }
  ).setHostsAndSync(hosts);
}

function seedHost(serverId: string, projectId: string): void {
  useSessionStore.getState().initializeSession(serverId, null as unknown as DaemonClient);
  const entry = workspace(projectId);
  seedRuntimeWorkspaces(serverId, new Map([[entry.id, entry]]));
  useSessionStore.getState().setHasHydratedWorkspaces(serverId, true);
}

let scope: ReturnType<typeof useNewWorkspaceInitialContext> | null = null;

function ScopeProbe(): null {
  scope = useNewWorkspaceInitialContext({ serverId: KEPT_HOST });
  return null;
}

let root: Root | null = null;
let container: HTMLElement | null = null;

function start(): void {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(React.createElement(ScopeProbe));
  });
}

function read(): { hosts: string[]; projects: string[]; selectedServerId: string } {
  return {
    hosts: scope?.allHosts.map((host) => host.serverId) ?? [],
    projects: scope?.projects.map((project) => project.projectName) ?? [],
    selectedServerId: scope?.selectedServerId ?? "",
  };
}

beforeEach(() => {
  act(() => {
    useSidebarViewStore.setState({ hostFilters: [], projectFilters: [] });
    setHostProfiles([hostProfile(KEPT_HOST), hostProfile(HIDDEN_HOST)]);
    seedHost(KEPT_HOST, "project-kept");
    seedHost(HIDDEN_HOST, "project-hidden");
  });
});

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
    root = null;
  }
  container?.remove();
  container = null;
  scope = null;
  act(() => {
    useSidebarViewStore.setState({ hostFilters: [], projectFilters: [] });
    useSessionStore.getState().clearSession(KEPT_HOST);
    useSessionStore.getState().clearSession(HIDDEN_HOST);
    setHostProfiles([]);
  });
});

test("every computer's projects are offered when no computer is turned off", () => {
  start();
  expect(read()).toEqual({
    hosts: [KEPT_HOST, HIDDEN_HOST],
    projects: ["project-hidden", "project-kept"],
    selectedServerId: KEPT_HOST,
  });
});

test("a turned-off computer contributes neither a host nor its projects", () => {
  act(() => {
    useSidebarViewStore.setState({ hostFilters: [KEPT_HOST] });
  });
  start();
  expect(read()).toEqual({
    hosts: [KEPT_HOST],
    projects: ["project-kept"],
    selectedServerId: KEPT_HOST,
  });
});

test("a hidden project is not offered", () => {
  act(() => {
    useSidebarViewStore.setState({ projectFilters: ["project-kept"] });
  });
  start();
  expect(read().projects).toEqual(["project-kept"]);
});

test("a project preference naming nothing in view goes inert rather than emptying the picker", () => {
  act(() => {
    useSidebarViewStore.setState({ hostFilters: [KEPT_HOST] });
  });
  start();
  act(() => {
    useSidebarViewStore.setState({ projectFilters: ["project-hidden"] });
  });
  expect(read()).toEqual({
    hosts: [KEPT_HOST],
    projects: ["project-kept"],
    selectedServerId: KEPT_HOST,
  });
});
