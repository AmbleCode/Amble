// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { PluginTranslationRuntime } from "@amble/plugin/client/host";
import {
  useAmble,
  useRpc,
  useWorkspace,
  useWorkspaceLayout,
  useWorkspaces,
  type PluginWorkspaceLayout,
} from "@amble/plugin/client";
import { defineRpc } from "@amble/plugin";
import { createAmbleApi, type AmbleApi } from "@amble/client";
import { DaemonClient } from "@amble/client/internal/daemon-client";
import { QueryClient } from "@tanstack/react-query";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import type { PluginWorkspaceSnapshot } from "@amble/plugin";
import type { PluginClientStateSource } from "@amble/plugin/client/host";
import type { ToastApi } from "@/components/toast-host";
import { useSessionStore, type WorkspaceDescriptor } from "@/stores/session-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { seedSessionWorkspaces } from "@/test/seed-session";
import { PluginInstallationProvider } from "./installation-provider";
import { PluginEnvironmentProvider } from "./popover";
import type { InstalledPlugin } from "./types";

const status = defineRpc({
  name: "deploys.status",
  input: z.object({}),
  output: z.object({ state: z.string() }),
});

function installation(invoked: string[]): InstalledPlugin {
  return {
    id: "deploys",
    serverId: "host",
    clientBundle: "",
    lifetime: new AbortController(),
    locale: "en",
    i18n: new PluginTranslationRuntime({ getLocale: () => "en", subscribe: () => () => {} }),
    amble: createAmbleApi(
      new DaemonClient({
        url: "ws://127.0.0.1:1",
        clientId: "installation-provider",
        reconnect: { enabled: false },
      }),
    ),
    invoke: async (method) => {
      invoked.push(method);
      return { state: "green" };
    },
    subscribe: () => {
      throw new Error("Subscriptions are not used here");
    },
    queryClient: new QueryClient(),
    cleanup: () => undefined,
    settingsScreens: [],
    surfaces: [],
    sidebarViews: [],
    sidebarItems: { header: [], footer: [] },
    legacySidebarItems: [],
    workspaceRowBadgeItems: [],
    filePanels: [],
    composerItems: [],
    composerPillItems: [],
    newWorkspaceItems: [],
    workspacePanels: [],
    actions: [],
    keybindings: [],
    commandCenterItems: [],
    clientSlashCommands: [],
    attachmentSources: [],
    themes: [],
    timelineTransformers: [],
    timelineRenderers: [],
    notificationOpenHandlers: [],
    chatFooterItems: [],
  };
}

it("gives every surface the installation's client and RPCs on its first frame", async () => {
  const invoked: string[] = [];
  const plugin = installation(invoked);
  const received: AmbleApi[] = [];
  let rpc: ((input: Record<string, never>) => Promise<unknown>) | null = null;
  function Surface({ name }: { name: string }) {
    received.push(useAmble());
    rpc = useRpc(status);
    return <span>{name}</span>;
  }

  const markup = ["Screen", "Sidebar item", "Popover"]
    .map((name) =>
      renderToStaticMarkup(
        <PluginInstallationProvider plugin={plugin}>
          <Surface name={name} />
        </PluginInstallationProvider>,
      ),
    )
    .join("");

  expect(markup).toBe("<span>Screen</span><span>Sidebar item</span><span>Popover</span>");
  expect(received).toEqual([plugin.amble, plugin.amble, plugin.amble]);
  expect(received.every((amble) => amble === plugin.amble)).toBe(true);
  await expect(rpc!({})).resolves.toEqual({ state: "green" });
  expect(invoked).toEqual(["deploys.status"]);
  plugin.lifetime.abort();
  await plugin.amble.dispose();
});

it("lets every surface read state through the plugin state hooks", async () => {
  const plugin = installation([]);
  function Surface() {
    return <span>{useWorkspaces().length} workspaces</span>;
  }

  const markup = renderToStaticMarkup(
    <PluginInstallationProvider plugin={plugin}>
      <Surface />
    </PluginInstallationProvider>,
  );

  expect(markup).toBe("<span>0 workspaces</span>");
  plugin.lifetime.abort();
  await plugin.amble.dispose();
});

function pluginEnvironment(plugin: InstalledPlugin, state: PluginClientStateSource) {
  return { installation: plugin, state, toast: {} as ToastApi };
}

it("lets a surface read the state source its host passes", async () => {
  const plugin = installation([]);
  // A sidebar view spans every connected host, so its source is not the installation's host.
  const workspace = { id: "ws-on-another-host" } as PluginWorkspaceSnapshot;
  const state: PluginClientStateSource = {
    subscribe: () => () => undefined,
    getWorkspace: () => workspace,
    getAgent: () => null,
    getProject: () => null,
    getTerminal: () => null,
    getSnapshot: () => ({ workspaces: [], agents: [], projects: [], terminals: [] }),
  };
  function Surface() {
    return <span>{useWorkspace("ws-on-another-host")?.id}</span>;
  }

  const environment = pluginEnvironment(plugin, state);

  const markup = renderToStaticMarkup(
    <PluginEnvironmentProvider environment={environment}>
      <Surface />
    </PluginEnvironmentProvider>,
  );

  expect(markup).toBe("<span>ws-on-another-host</span>");
  plugin.lifetime.abort();
  await plugin.amble.dispose();
});

it("lets a surface arrange a workspace's layout and read it reactively", async () => {
  await vi.waitFor(() => expect(useWorkspaceLayoutStore.persist.hasHydrated()).toBe(true));
  const plugin = installation([]);
  useSessionStore.getState().initializeSession("host", {} as DaemonClient);
  seedSessionWorkspaces(
    "host",
    new Map([
      [
        "ws",
        {
          id: "ws",
          projectId: "project",
          projectDisplayName: "project",
          projectRootPath: "/repo",
          workspaceDirectory: "/repo",
          projectKind: "git",
        } as WorkspaceDescriptor,
      ],
    ]),
  );
  let handle: PluginWorkspaceLayout | null = null;
  function Surface() {
    handle = useWorkspaceLayout("ws");
    const focused = useWorkspaceLayout("ws", (state) =>
      state.tabs.find((tab) => tab.id === state.focusedTabId),
    );
    return <span>{focused?.panelId}</span>;
  }
  const render = () =>
    renderToStaticMarkup(
      <PluginInstallationProvider plugin={plugin}>
        <Surface />
      </PluginInstallationProvider>,
    );

  expect(render()).toBe("<span>amble/new_tab</span>");
  handle!.open({ panelId: "amble/file", params: { path: "src/a.ts" } });
  expect(render()).toBe("<span>amble/file</span>");
  plugin.lifetime.abort();
  await plugin.amble.dispose();
});
