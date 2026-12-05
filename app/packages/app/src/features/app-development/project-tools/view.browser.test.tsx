import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ProjectToolsEntry } from "./view";
import { QuickAccessProjectTools } from "./quick-access";
import { useProjectToolPreferences } from "./store";
import { RetainedPanelActivity } from "@/components/retained-panel";
import type { HostApp } from "@getpaseo/protocol/host-apps";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";

const fixture = vi.hoisted(() => ({
  connected: true,
  active: true,
  retainedActive: true,
  clientAvailable: true,
  workspaceAvailable: true,
  owner: true,
  supported: true,
  documentSupported: true,
  discoverySupported: false,
  workspace: {
    name: "Artwork worktree",
    projectId: "design-project",
    workspaceDirectory: "/projects/design-worktree",
    projectDisplayName: "A project with a long descriptive name for its current artwork",
  },
  opened: vi.fn(),
  client: {
    listHostApps: vi.fn(
      async (): Promise<{ supported: boolean; reason?: string; apps: HostApp[] }> => ({
        supported: true,
        apps: [],
      }),
    ),
    registerProjectToolApp: vi.fn(
      async (_appId: string, _projectId: string, _options?: { applicationOnly?: true }) => ({
        sourceId: "registered-photo",
      }),
    ),
    listStreamApps: vi.fn(
      async (): Promise<{ sources: StreamSource[] }> => ({
        sources: [
          {
            sourceId: "photoshop",
            title: "Photoshop",
            kind: "file",
            projectTool: "photoshop",
            projectLaunchTarget: "file",
            projectFileExtensions: [".psd"],
            documentLaunchAvailable: true,
            launchAvailable: true,
            available: true,
          },
        ],
      }),
    ),
    listDirectory: vi.fn(async () => ({
      entries: [{ name: "poster.psd", path: "poster.psd", kind: "file" }],
    })),
    launchStreamApp: vi.fn(
      async (): Promise<{ result: { status: string; code?: string } }> => ({
        result: { status: "started" },
      }),
    ),
  },
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => (fixture.clientAvailable ? fixture.client : null),
  useHostRuntimeIsConnected: () => fixture.connected,
  useHosts: () => [{ serverId: "host", label: "Design workstation", name: "Design workstation" }],
  useHostRuntimeSnapshot: () => ({
    activeConnection: { type: "directTcp", endpoint: "127.0.0.1:6768" },
  }),
}));
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: (_serverId: string, feature: string) => {
    if (feature === "streamAppDocumentLaunch") return fixture.documentSupported;
    if (feature === "projectToolDiscovery" || feature === "hostApps")
      return fixture.discoverySupported;
    return fixture.supported;
  },
}));
vi.mock("@/stores/session-store-hooks", () => ({
  useWorkspaceKeys: () => ["design-worktree"],
  useWorkspace: () => (fixture.workspaceAvailable ? fixture.workspace : null),
  useWorkspaceStructure: () => ({ projects: [] }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          serverInfo: { permissions: fixture.owner ? ["daemon.manage"] : ["workspace.read"] },
        },
      },
    }),
}));
vi.mock("expo-router", () => ({
  router: { push: vi.fn() },
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/",
}));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("lucide-react-native", async () => {
  const original = await vi.importActual("lucide-react-native");
  const { default: ArrowLeft } = await vi.importActual<{ default: React.ElementType }>(
    "lucide-react-native/icons/arrow-left",
  );
  return { ...original, ArrowLeft };
});
vi.mock("react-native-svg", () => ({
  Svg: (props: Record<string, unknown>) => React.createElement("svg", props),
  Path: (props: Record<string, unknown>) => React.createElement("path", props),
  Line: (props: Record<string, unknown>) => React.createElement("line", props),
  Polyline: (props: Record<string, unknown>) => React.createElement("polyline", props),
}));
vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  return {
    useTranslation: () => ({
      t: (key: string) => {
        const value = key
          .split(".")
          .reduce<unknown>(
            (current, part) =>
              current && typeof current === "object"
                ? (current as Record<string, unknown>)[part]
                : undefined,
            en,
          );
        return typeof value === "string" ? value : key;
      },
    }),
  };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {}, breakpoint: undefined }),
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof darkTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});
const originalClient = fixture.client;
const originalListStreamApps = fixture.client.listStreamApps.getMockImplementation()!;
beforeEach(async () => {
  fixture.client = originalClient;
  fixture.connected = true;
  fixture.active = true;
  fixture.retainedActive = true;
  fixture.clientAvailable = true;
  fixture.workspaceAvailable = true;
  fixture.owner = true;
  fixture.supported = true;
  fixture.documentSupported = true;
  fixture.discoverySupported = false;
  fixture.client.listHostApps.mockReset().mockResolvedValue({ supported: true, apps: [] });
  fixture.client.registerProjectToolApp
    .mockReset()
    .mockResolvedValue({ sourceId: "registered-photo" });
  fixture.client.listStreamApps.mockReset().mockImplementation(originalListStreamApps);
  fixture.workspace.projectId = "design-project";
  fixture.workspace.workspaceDirectory = "/projects/design-worktree";
  fixture.client.launchStreamApp.mockClear();
  fixture.client.listStreamApps.mockClear();
  fixture.client.listDirectory.mockClear();
  fixture.opened.mockClear();
  await useProjectToolPreferences.persist.rehydrate();
  useProjectToolPreferences.setState({ byProject: {} });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
async function mount() {
  const container = document.createElement("div");
  container.style.background = "#121214";
  container.style.minHeight = "100vh";
  document.body.append(container);
  const root = createRoot(container);
  const render = () =>
    root.render(
      <RetainedPanelActivity active={fixture.retainedActive}>
        <ProjectToolsEntry
          serverId="host"
          workspaceId="design-worktree"
          active={fixture.active}
          onOpenNative={fixture.opened}
        />
      </RetainedPanelActivity>,
    );
  await act(async () => render());
  return {
    render: async () => {
      await act(async () => render());
    },
    close: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

const discoveredPhotoshop: HostApp = {
  id: "installed-photo",
  name: "Adobe Photoshop 2026",
  target: "/Applications/Adobe Photoshop 2026.app",
};
function discoverPhotoshop() {
  fixture.discoverySupported = true;
  fixture.client.listHostApps.mockResolvedValue({ supported: true, apps: [discoveredPhotoshop] });
  fixture.client.listStreamApps.mockResolvedValue({ sources: [] });
}

test("opening remembers the chosen application across remounts without Make preferred", async () => {
  const { sources } = await originalListStreamApps();
  fixture.client.listStreamApps.mockResolvedValue({
    sources: [sources[0], { ...sources[0], sourceId: "other-editor", title: "Other editor" }],
  });
  let mounted = await mount();
  try {
    await page.getByTestId("project-tools-open").click();
    await page.getByRole("button", { name: "Application (Other editor)", exact: true }).click();
    await page.getByText("Photoshop", { exact: true }).click();
    await page.getByTestId("project-tool-confirm").click();
    await expect.poll(() => fixture.opened.mock.calls.length).toBe(1);
    const key = JSON.stringify(["host", "design-project"]);
    expect(useProjectToolPreferences.getState().byProject[key]?.preferred).toBe("photoshop");
    await expect
      .poll(() => AsyncStorage.getItem("amble-project-tools-v1"))
      .toContain('"preferred":"photoshop"');
    await mounted.close();
    await useProjectToolPreferences.persist.rehydrate();
    mounted = await mount();
    await expect.element(page.getByText("Open in Photoshop…", { exact: true })).toBeVisible();
    await page.getByTestId("project-tools-open").click();
    await expect
      .element(page.getByRole("button", { name: "Application (Photoshop)", exact: true }))
      .toBeVisible();
    expect(
      useProjectToolPreferences.getState().byProject[JSON.stringify(["host", "other-project"])],
    ).toBeUndefined();
    expect(
      useProjectToolPreferences.getState().byProject[
        JSON.stringify(["other-host", "design-project"])
      ],
    ).toBeUndefined();
  } finally {
    await mounted.close();
  }
});

test("an explicitly preferred browsed app returns after remount even without a matching project file", async () => {
  fixture.discoverySupported = true;
  fixture.client.listHostApps.mockResolvedValue({
    supported: true,
    apps: [{ id: "freecad", name: "FreeCAD", target: "/Applications/FreeCAD.app" }],
  });
  let mounted = await mount();
  try {
    await page.getByTestId("project-tools-open").click();
    await page.getByTestId("project-tools-browse").click();
    await page.getByTestId("host-app-row-freecad").click();
    await page.getByTestId("project-tools-more").click();
    await page.getByRole("menuitem", { name: /^Make preferred/ }).click();
    await expect
      .poll(() => AsyncStorage.getItem("amble-project-tools-v1"))
      .toContain('"preferred":"installed:freecad"');
    await mounted.close();
    await useProjectToolPreferences.persist.rehydrate();
    mounted = await mount();
    await expect.element(page.getByText("Open in FreeCAD…", { exact: true })).toBeVisible();
    await page.getByTestId("project-tools-open").click();
    await expect
      .element(page.getByRole("button", { name: "Application (FreeCAD)", exact: true }))
      .toBeVisible();
    expect(fixture.client.registerProjectToolApp).not.toHaveBeenCalled();
    expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
  } finally {
    await mounted.close();
  }
});

test.each([390, 1280])(
  "browses and adds an app to the project's Remote Desktop apps without launching at %spx",
  async (width) => {
    await page.viewport(width, 900);
    fixture.discoverySupported = true;
    const cad: HostApp = { id: "freecad", name: "FreeCAD", target: "/Applications/FreeCAD.app" };
    fixture.client.listHostApps.mockResolvedValue({
      supported: true,
      apps: [cad, discoveredPhotoshop],
    });
    fixture.client.registerProjectToolApp.mockImplementationOnce(async () => {
      fixture.client.listStreamApps.mockResolvedValue({
        sources: [
          {
            sourceId: "registered-cad",
            title: "FreeCAD",
            kind: "file",
            projectIds: ["design-project"],
            available: false,
            launchAvailable: true,
          },
        ],
      });
      return { sourceId: "registered-cad" };
    });
    const mounted = await mount();
    try {
      await page.getByTestId("project-tools-open").click();
      await page.getByTestId("project-tools-browse").click();
      await expect.element(page.getByTestId("host-app-picker")).toBeVisible();
      await page.getByTestId("host-app-picker-search").fill("freecad");
      await expect
        .element(page.getByTestId("host-app-row-installed-photo"))
        .not.toBeInTheDocument();
      await page.screenshot({
        path: `../../../../../../../output/project-tools-20261015/browse-project-app-${width}-dark.png`,
      });
      await page.getByTestId("host-app-row-freecad").click();
      await expect.element(page.getByText(/Choose your project inside FreeCAD/)).toBeVisible();
      expect(fixture.client.registerProjectToolApp).not.toHaveBeenCalled();
      expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
      await page.getByTestId("project-tool-add").click();
      await expect
        .element(page.getByText("Added to this project’s Remote Desktop apps.", { exact: true }))
        .toBeVisible();
      expect(fixture.client.registerProjectToolApp).toHaveBeenCalledExactlyOnceWith(
        "freecad",
        "design-project",
        { applicationOnly: true },
      );
      expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
      expect(fixture.opened).not.toHaveBeenCalled();
      expect(
        useProjectToolPreferences.getState().byProject[JSON.stringify(["host", "design-project"])]
          ?.preferred,
      ).toBe("registered-cad");
      await expect
        .element(page.getByRole("button", { name: "Open application", exact: true }))
        .toBeVisible();
      await page.screenshot({
        path: `../../../../../../../output/project-tools-20261015/added-project-app-${width}-dark.png`,
      });
    } finally {
      await mounted.close();
    }
  },
);

test("browsed known apps can be added without a matching document and opened after choosing one", async () => {
  discoverPhotoshop();
  fixture.client.listDirectory.mockResolvedValueOnce({ entries: [] });
  fixture.client.registerProjectToolApp.mockImplementationOnce(async () => {
    fixture.client.listStreamApps.mockResolvedValue({
      sources: [
        {
          sourceId: "registered-photo",
          title: discoveredPhotoshop.name,
          kind: "file",
          projectLaunchTarget: "file",
          projectTool: "photoshop",
          projectFileExtensions: [".psd"],
          documentLaunchAvailable: true,
          launchAvailable: true,
          available: true,
        },
      ],
    });
    return { sourceId: "registered-photo" };
  });
  const mounted = await mount();
  try {
    await page.getByTestId("project-tools-open").click();
    await page.getByTestId("project-tools-browse").click();
    await page.getByTestId("host-app-row-installed-photo").click();
    await expect.element(page.getByTestId("project-tool-confirm")).toBeDisabled();
    await expect.element(page.getByTestId("project-tool-add")).not.toBeDisabled();
    await page.getByTestId("project-tool-add").click();
    await expect
      .element(page.getByText("Added to this project’s Remote Desktop apps.", { exact: true }))
      .toBeVisible();
    expect(fixture.client.registerProjectToolApp).toHaveBeenCalledExactlyOnceWith(
      "installed-photo",
      "design-project",
    );
    expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
    await page.getByRole("textbox", { name: "Document path", exact: true }).fill("art/later.psd");
    await page.getByTestId("project-tool-confirm").click();
    await expect.poll(() => fixture.opened.mock.calls.length).toBe(1);
    expect(fixture.client.launchStreamApp).toHaveBeenCalledWith("registered-photo", {
      projectId: "design-project",
      workspaceId: "design-worktree",
      relativePath: "art/later.psd",
    });
  } finally {
    await mounted.close();
  }
});

test.each([390, 1280])(
  "discovers an unsaved installed app and confirms before opening at %spx",
  async (width) => {
    await page.viewport(width, 900);
    discoverPhotoshop();
    fixture.client.registerProjectToolApp.mockImplementationOnce(async () => {
      fixture.client.listStreamApps.mockResolvedValue({
        sources: [
          {
            sourceId: "registered-photo",
            title: discoveredPhotoshop.name,
            kind: "file",
            projectTool: "photoshop",
            projectLaunchTarget: "file",
            projectFileExtensions: [".psd"],
            documentLaunchAvailable: true,
            launchAvailable: true,
            available: true,
          },
        ],
      });
      return { sourceId: "registered-photo" };
    });
    const mounted = await mount();
    try {
      await expect
        .element(page.getByText("Open in Adobe Photoshop 2026…", { exact: true }))
        .toBeVisible();
      expect(fixture.client.registerProjectToolApp).not.toHaveBeenCalled();
      expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
      await page.getByTestId("project-tools-open").click();
      await expect
        .element(page.getByText("Installed on Design workstation", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Add and open", exact: true }))
        .toBeVisible();
      await page.screenshot({
        path: `../../../../../../../output/project-tools-20261015/discovered-project-${width}-dark.png`,
      });
      await page.getByTestId("project-tool-confirm").click();
      await expect.poll(() => fixture.opened.mock.calls.length).toBe(1);
      expect(fixture.client.registerProjectToolApp).toHaveBeenCalledExactlyOnceWith(
        "installed-photo",
        "design-project",
      );
      expect(fixture.client.launchStreamApp).toHaveBeenCalledWith("registered-photo", {
        projectId: "design-project",
        workspaceId: "design-worktree",
        relativePath: "poster.psd",
      });
      expect(fixture.client.registerProjectToolApp.mock.invocationCallOrder[0]).toBeLessThan(
        fixture.client.launchStreamApp.mock.invocationCallOrder[0],
      );
    } finally {
      await mounted.close();
    }
  },
);

test("multiple installed matches remain selectable and remembering/dismissing never adds or opens", async () => {
  discoverPhotoshop();
  fixture.client.listHostApps.mockResolvedValue({
    supported: true,
    apps: [
      discoveredPhotoshop,
      {
        ...discoveredPhotoshop,
        id: "photo-2025",
        name: "Adobe Photoshop 2025",
        target: "/Applications/Adobe Photoshop 2025.app",
      },
    ],
  });
  const mounted = await mount();
  try {
    await expect
      .element(page.getByText("Open in Adobe Photoshop 2025…", { exact: true }))
      .toBeVisible();
    await page.getByTestId("project-tools-open").click();
    await page
      .getByRole("button", { name: "Application (Adobe Photoshop 2025)", exact: true })
      .click();
    await page.getByText("Adobe Photoshop 2026", { exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: "Add and open", exact: true }))
      .toBeVisible();
    await page.getByTestId("project-tools-more").click();
    await page.getByRole("menuitem", { name: /^Make preferred/ }).click();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(fixture.client.registerProjectToolApp).not.toHaveBeenCalled();
    expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
  } finally {
    await mounted.close();
  }
});

test("a missing suitable app keeps manual setup available without adding anything", async () => {
  discoverPhotoshop();
  fixture.client.listHostApps.mockResolvedValue({
    supported: true,
    apps: [{ id: "other", name: "Unrelated editor", target: "C:\\Apps\\other.exe" }],
  });
  const mounted = await mount();
  try {
    await page.getByTestId("project-tools-open").click();
    await expect.element(page.getByText(/No suitable application is ready here/)).toBeVisible();
    await page.getByTestId("project-tools-more").click();
    await expect
      .element(page.getByRole("menuitem", { name: "Manage applications", exact: true }))
      .toBeVisible();
    expect(fixture.client.registerProjectToolApp).not.toHaveBeenCalled();
  } finally {
    await mounted.close();
  }
});

test("failed installed-app discovery keeps saved apps usable and offers Retry", async () => {
  fixture.discoverySupported = true;
  fixture.client.listHostApps.mockRejectedValueOnce(new Error("private host failure"));
  const mounted = await mount();
  try {
    await page.getByTestId("project-tools-open").click();
    await expect
      .element(page.getByText(/Installed applications could not be checked/))
      .toBeVisible();
    await expect.element(page.getByTestId("project-tool-confirm")).not.toBeDisabled();
    expect(document.body.textContent).not.toContain("private host failure");
    await page.getByRole("button", { name: "Retry discovery", exact: true }).click();
    await expect.poll(() => fixture.client.listHostApps.mock.calls.length).toBe(2);
    expect(fixture.client.registerProjectToolApp).not.toHaveBeenCalled();
  } finally {
    await mounted.close();
  }
});

test("a late installed match cannot replace the application and document being reviewed", async () => {
  fixture.discoverySupported = true;
  let complete!: (result: { supported: boolean; apps: HostApp[] }) => void;
  fixture.client.listHostApps.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const saved = await originalListStreamApps();
  fixture.client.listStreamApps.mockResolvedValue({
    sources: [{ ...saved.sources[0], title: "Z editor", projectTool: "custom" }],
  });
  const mounted = await mount();
  try {
    await expect.element(page.getByText("Open in Z editor…", { exact: true })).toBeVisible();
    await page.getByTestId("project-tools-open").click();
    const input = page.getByRole("textbox", { name: "Document path", exact: true });
    await input.fill("edits/my draft.psd");
    await act(async () => complete({ supported: true, apps: [discoveredPhotoshop] }));
    await expect
      .element(page.getByRole("button", { name: "Application (Z editor)", exact: true }))
      .toBeVisible();
    await expect.element(input).toHaveValue("edits/my draft.psd");
    await expect
      .element(page.getByRole("button", { name: "Open application", exact: true }))
      .toBeVisible();
    expect(fixture.client.registerProjectToolApp).not.toHaveBeenCalled();
    expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
  } finally {
    await mounted.close();
  }
});

test("older hosts keep saved app opening without requesting installed-app registration", async () => {
  const mounted = await mount();
  try {
    await page.getByTestId("project-tools-open").click();
    await expect
      .element(page.getByText(/Automatic application discovery is unavailable/))
      .toBeVisible();
    expect(fixture.client.listHostApps).not.toHaveBeenCalled();
    await page.getByTestId("project-tool-confirm").click();
    await expect.poll(() => fixture.opened.mock.calls.length).toBe(1);
    expect(fixture.client.registerProjectToolApp).not.toHaveBeenCalled();
  } finally {
    await mounted.close();
  }
});

test.each(["open", "add"])(
  "late %s registration cannot continue after leaving the selected project",
  async (mode) => {
    discoverPhotoshop();
    let complete!: (result: { sourceId: string }) => void;
    fixture.client.registerProjectToolApp.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const mounted = await mount();
    try {
      await expect
        .element(page.getByText("Open in Adobe Photoshop 2026…", { exact: true }))
        .toBeVisible();
      await page.getByTestId("project-tools-open").click();
      await page.getByTestId(mode === "open" ? "project-tool-confirm" : "project-tool-add").click();
      await expect.poll(() => fixture.client.registerProjectToolApp.mock.calls.length).toBe(1);
      fixture.workspace.projectId = "different-project";
      await mounted.render();
      await act(async () => complete({ sourceId: "registered-photo" }));
      expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
      expect(fixture.opened).not.toHaveBeenCalled();
      expect(
        useProjectToolPreferences.getState().byProject[
          JSON.stringify(["host", "different-project"])
        ],
      ).toBeUndefined();
    } finally {
      await mounted.close();
    }
  },
);

test("failed add reports an add failure without claiming an application was opened", async () => {
  discoverPhotoshop();
  fixture.client.registerProjectToolApp.mockRejectedValueOnce(new Error("private catalog error"));
  const mounted = await mount();
  try {
    await page.getByTestId("project-tools-open").click();
    await page.getByTestId("project-tool-add").click();
    await expect.element(page.getByText(/Could not add this application/)).toBeVisible();
    expect(document.body.textContent).not.toContain("private catalog error");
    expect(document.body.textContent).not.toContain("Could not confirm the application opened");
    expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
    expect(fixture.opened).not.toHaveBeenCalled();
  } finally {
    await mounted.close();
  }
});

test("unsupported enumeration has a distinct state and no automatic setup", async () => {
  fixture.discoverySupported = true;
  fixture.client.listHostApps.mockResolvedValue({
    supported: false,
    reason: "not available",
    apps: [],
  });
  const mounted = await mount();
  try {
    await page.getByTestId("project-tools-open").click();
    await expect
      .element(page.getByText(/This computer could not list installed applications/))
      .toBeVisible();
    await page.getByRole("button", { name: "Retry discovery", exact: true }).click();
    await expect.poll(() => fixture.client.listHostApps.mock.calls.length).toBe(2);
    expect(fixture.client.registerProjectToolApp).not.toHaveBeenCalled();
  } finally {
    await mounted.close();
  }
});
test.each([390, 1280])(
  "explicit native project opening and edited file validation at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    const view = await mount();
    try {
      await page.getByRole("button", { name: "Open in Photoshop…", exact: true }).click();
      await expect.element(page.getByText(/A project with a long descriptive name/)).toBeVisible();
      expect(
        getComputedStyle(page.getByText(/A project with a long descriptive name/).element()).color,
      ).not.toBe("rgb(0, 0, 0)");
      expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
      const input = page.getByRole("textbox", { name: "Document path", exact: true });
      await input.fill("");
      await expect.element(page.getByTestId("project-tool-confirm")).toBeDisabled();
      await input.fill("designs/updated poster.psd");
      await expect.element(input).toHaveValue("designs/updated poster.psd");
      await page.screenshot({
        path: `../../../../../../../output/project-tools-20261015/open-project-${width}-dark.png`,
      });
      await page.getByTestId("project-tool-confirm").click();
      await expect.poll(() => fixture.opened.mock.calls.length).toBe(1);
      expect(fixture.client.launchStreamApp).toHaveBeenCalledWith("photoshop", {
        projectId: "design-project",
        workspaceId: "design-worktree",
        relativePath: "designs/updated poster.psd",
      });
      expect(fixture.opened).toHaveBeenCalledWith(
        expect.objectContaining({ sourceId: "photoshop" }),
        true,
      );
    } finally {
      await view.close();
    }
  },
);
async function mountQuickAccess(query = "") {
  const container = document.createElement("div");
  container.style.cssText = "background:#121214;min-height:100vh;padding:16px";
  document.body.append(container);
  const root = createRoot(container);
  const render = () =>
    root.render(<QuickAccessProjectTools serverId="host" query={query} onOpen={fixture.opened} />);
  await act(async () => render());
  return {
    render: async () => {
      await act(async () => render());
    },
    close: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

test("Quick Access retains saved project/document launch without installed discovery", async () => {
  await page.viewport(1280, 800);
  const view = await mountQuickAccess();
  try {
    await page.getByRole("button", { name: "Open a project in an application…" }).click();
    await page
      .getByRole("button", { name: `${fixture.workspace.projectDisplayName} · Artwork worktree` })
      .click();
    const path = page.getByRole("textbox", { name: "Document path", exact: true });
    await path.fill("designs/updated poster.psd");
    await page.getByRole("button", { name: "Change project or worktree" }).click();
    await page
      .getByRole("button", { name: `${fixture.workspace.projectDisplayName} · Artwork worktree` })
      .click();
    await expect.element(path).toHaveValue("designs/updated poster.psd");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.getByRole("button", { name: "Open a project in an application…" }).click();
    await expect.element(path).toHaveValue("designs/updated poster.psd");
    await page.screenshot({
      path: "../../../../.vitest-screenshots/quick-access-project-review-1280.png",
    });
    await page.getByTestId("project-tool-confirm").click();
    await expect.poll(() => fixture.opened.mock.calls.length).toBe(1);
    expect(fixture.client.launchStreamApp).toHaveBeenCalledWith("photoshop", {
      projectId: "design-project",
      workspaceId: "design-worktree",
      relativePath: "designs/updated poster.psd",
    });
    expect(fixture.client.registerProjectToolApp).not.toHaveBeenCalled();
    expect(fixture.client.listHostApps).not.toHaveBeenCalled();
    await expect.element(page.getByTestId("project-tool-confirm")).not.toBeInTheDocument();
  } finally {
    await view.close();
  }
});

test("Quick Access finds an installed app and adds it only after project review", async () => {
  await page.viewport(390, 844);
  fixture.discoverySupported = true;
  fixture.client.listHostApps.mockResolvedValue({
    supported: true,
    apps: [
      { id: "notes", name: "Notepad", target: "C:\\Windows\\notepad.exe" },
      { id: "other", name: "Another application", target: "C:\\Apps\\another.exe" },
    ],
  });
  fixture.client.listStreamApps.mockImplementation(async () => ({
    sources: fixture.client.registerProjectToolApp.mock.calls.length
      ? [
          {
            sourceId: "registered-photo",
            kind: "file",
            title: "Notepad",
            launchAvailable: true,
            available: true,
          },
        ]
      : [],
  }));
  const view = await mountQuickAccess("  NOTE  ");
  try {
    await page.getByRole("button", { name: "Choose installed Notepad" }).click();
    expect(fixture.client.registerProjectToolApp).not.toHaveBeenCalled();
    expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
    await expect
      .element(page.getByRole("button", { name: "Choose installed Another application" }))
      .not.toBeInTheDocument();
    await page
      .getByRole("button", { name: `${fixture.workspace.projectDisplayName} · Artwork worktree` })
      .click();
    await expect.element(page.getByTestId("project-tool-add")).toBeVisible();
    expect(fixture.client.registerProjectToolApp).not.toHaveBeenCalled();
    await page.screenshot({
      path: "../../../../.vitest-screenshots/quick-access-project-review-390.png",
    });
    await page.getByTestId("project-tool-add").click();
    await expect.poll(() => fixture.client.registerProjectToolApp.mock.calls.length).toBe(1);
    expect(fixture.client.registerProjectToolApp).toHaveBeenCalledWith("notes", "design-project", {
      applicationOnly: true,
    });
    await expect
      .element(page.getByText("Added to this project’s Remote Desktop apps."))
      .toBeVisible();
    expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
    expect(fixture.opened).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect.element(page.getByTestId("project-tool-add")).not.toBeInTheDocument();
  } finally {
    await view.close();
  }
});

test.each(["denied", "offline", "unsupported"])(
  "Quick Access %s never enumerates installed apps",
  async (state) => {
    fixture.discoverySupported = true;
    if (state === "denied") fixture.owner = false;
    if (state === "offline") fixture.connected = false;
    if (state === "unsupported") fixture.supported = false;
    const view = await mountQuickAccess("Photoshop");
    try {
      await expect.element(page.getByTestId("quick-access-installed-apps")).not.toBeInTheDocument();
      expect(fixture.client.listHostApps).not.toHaveBeenCalled();
      expect(fixture.client.registerProjectToolApp).not.toHaveBeenCalled();
      expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
    } finally {
      await view.close();
    }
  },
);

test("revoked Quick Access review cannot launch after registration finishes", async () => {
  fixture.discoverySupported = true;
  fixture.client.listHostApps.mockResolvedValue({
    supported: true,
    apps: [{ id: "notes", name: "Notepad", target: "C:\\Windows\\notepad.exe" }],
  });
  const pending = deferred<{ sourceId: string }>();
  fixture.client.registerProjectToolApp.mockImplementationOnce(() => pending.promise);
  const view = await mountQuickAccess("Notepad");
  try {
    await page.getByRole("button", { name: "Choose installed Notepad" }).click();
    await page
      .getByRole("button", { name: `${fixture.workspace.projectDisplayName} · Artwork worktree` })
      .click();
    await page.getByTestId("project-tool-confirm").click();
    await expect.poll(() => fixture.client.registerProjectToolApp.mock.calls.length).toBe(1);
    fixture.owner = false;
    await view.render();
    await act(async () => pending.resolve({ sourceId: "registered-photo" }));
    expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
    expect(fixture.opened).not.toHaveBeenCalled();
  } finally {
    await view.close();
  }
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}
test("changing project identity cancels a pending launch even when its directory is unchanged", async () => {
  const pending = deferred<{ result: { status: string } }>();
  fixture.client.launchStreamApp.mockImplementationOnce(() => pending.promise);
  const view = await mount();
  try {
    await page.getByRole("button", { name: "Open in Photoshop…", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Document path", exact: true })
      .fill("drafts/old-project.psd");
    await page.getByTestId("project-tool-confirm").click();
    await expect.poll(() => fixture.client.launchStreamApp.mock.calls.length).toBe(1);
    fixture.workspace.projectId = "another-project-at-the-same-directory";
    await view.render();
    await act(async () => pending.resolve({ result: { status: "started" } }));
    expect(fixture.opened).not.toHaveBeenCalled();
    await expect.element(page.getByTestId("project-tools-sheet")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("project-tools-open")).toBeVisible();
    expect(fixture.client.listDirectory).toHaveBeenCalledWith("/projects/design-worktree", ".");
    await page.getByRole("button", { name: "Open in Photoshop…", exact: true }).click();
    await expect
      .element(page.getByRole("textbox", { name: "Document path", exact: true }))
      .toHaveValue("poster.psd");
  } finally {
    await view.close();
  }
});
test("revoking owner access while launch is pending prevents opening the returned app", async () => {
  const pending = deferred<{ result: { status: string } }>();
  fixture.client.launchStreamApp.mockImplementationOnce(() => pending.promise);
  const view = await mount();
  try {
    await page.getByRole("button", { name: "Open in Photoshop…", exact: true }).click();
    await page.getByTestId("project-tool-confirm").click();
    await expect.poll(() => fixture.client.launchStreamApp.mock.calls.length).toBe(1);
    fixture.owner = false;
    await view.render();
    await act(async () => pending.resolve({ result: { status: "started" } }));
    expect(fixture.opened).not.toHaveBeenCalled();
    await expect.element(page.getByTestId("project-tools-open")).not.toBeInTheDocument();
  } finally {
    await view.close();
  }
});
test("old discovery cannot replace files after switching the selected workspace directory", async () => {
  const pending = deferred<{ entries: { name: string; path: string; kind: string }[] }>();
  fixture.client.listDirectory.mockImplementationOnce(() => pending.promise);
  const view = await mount();
  try {
    await page.getByTestId("project-tools-open").click();
    await expect
      .element(page.getByText("Checking project applications…", { exact: true }))
      .toBeVisible();
    fixture.workspace.workspaceDirectory = "/projects/another-worktree";
    await view.render();
    await expect
      .element(page.getByRole("button", { name: "Open in Photoshop…", exact: true }))
      .toBeVisible();
    await act(async () =>
      pending.resolve({ entries: [{ name: "old.psd", path: "old.psd", kind: "file" }] }),
    );
    await page.getByRole("button", { name: "Open in Photoshop…", exact: true }).click();
    await expect
      .element(page.getByRole("textbox", { name: "Document path", exact: true }))
      .toHaveValue("poster.psd");
    expect(fixture.client.listDirectory).toHaveBeenCalledWith("/projects/another-worktree", ".");
  } finally {
    await view.close();
  }
});
test("closing the review preserves document edits and device preference without launching", async () => {
  const view = await mount();
  try {
    await page.getByRole("button", { name: "Open in Photoshop…", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Document path", exact: true })
      .fill("drafts/unsaved artwork.psd");
    await page.getByTestId("project-tools-more").click();
    await page.getByRole("menuitem", { name: /^Make preferred/ }).click();
    expect(
      useProjectToolPreferences.getState().byProject[JSON.stringify(["host", "design-project"])]
        .preferred,
    ).toBe("photoshop");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.getByRole("button", { name: "Open project in…", exact: true }).click();
    await expect
      .element(page.getByRole("textbox", { name: "Document path", exact: true }))
      .toHaveValue("drafts/unsaved artwork.psd");
    expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
  } finally {
    await view.close();
  }
});
test("host denial retains its diagnostic and the exact edited document", async () => {
  fixture.client.launchStreamApp.mockResolvedValueOnce({
    result: { status: "denied", code: "STREAM_ACCESS_DENIED" },
  });
  const view = await mount();
  try {
    await page.getByRole("button", { name: "Open in Photoshop…", exact: true }).click();
    const input = page.getByRole("textbox", { name: "Document path", exact: true });
    await input.fill("../../unapproved.psd");
    await page.getByTestId("project-tool-confirm").click();
    await expect.element(page.getByRole("alert")).toHaveTextContent("STREAM_ACCESS_DENIED");
    await expect.element(input).toHaveValue("../../unapproved.psd");
    expect(fixture.client.launchStreamApp).toHaveBeenCalledWith("photoshop", {
      projectId: "design-project",
      workspaceId: "design-worktree",
      relativePath: "../../unapproved.psd",
    });
    expect(fixture.opened).not.toHaveBeenCalled();
  } finally {
    await view.close();
  }
});
test("a host without document launch support explains the disabled action", async () => {
  fixture.documentSupported = false;
  const view = await mount();
  try {
    await page.getByRole("button", { name: "Open in Photoshop…", exact: true }).click();
    await expect.element(page.getByTestId("project-tool-confirm")).toBeDisabled();
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("This project can't be opened here");
    expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
  } finally {
    await view.close();
  }
});

test.each(["retained panel", "parent activity"])(
  "%s hiding preserves the draft and fences a pending launch",
  async (owner) => {
    const pending = deferred<{ result: { status: string } }>();
    fixture.client.launchStreamApp.mockImplementationOnce(() => pending.promise);
    const view = await mount();
    try {
      await page.getByRole("button", { name: "Open in Photoshop…", exact: true }).click();
      await page
        .getByRole("textbox", { name: "Document path", exact: true })
        .fill("drafts/retained.psd");
      await page.getByTestId("project-tool-confirm").click();
      await expect.poll(() => fixture.client.launchStreamApp.mock.calls.length).toBe(1);
      if (owner === "retained panel") fixture.retainedActive = false;
      else fixture.active = false;
      await view.render();
      await expect.element(page.getByTestId("project-tools-open")).not.toBeInTheDocument();
      await expect.element(page.getByTestId("project-tools-sheet")).not.toBeInTheDocument();
      const listCalls = fixture.client.listStreamApps.mock.calls.length;
      const directoryCalls = fixture.client.listDirectory.mock.calls.length;
      await act(async () => pending.resolve({ result: { status: "started" } }));
      expect(fixture.opened).not.toHaveBeenCalled();
      expect(fixture.client.listStreamApps).toHaveBeenCalledTimes(listCalls);
      expect(fixture.client.listDirectory).toHaveBeenCalledTimes(directoryCalls);
      fixture.retainedActive = true;
      fixture.active = true;
      await view.render();
      await expect
        .element(page.getByRole("textbox", { name: "Document path", exact: true }))
        .toHaveValue("drafts/retained.psd");
      expect(fixture.client.launchStreamApp).toHaveBeenCalledTimes(1);
      await expect.element(page.getByTestId("project-tool-confirm")).not.toBeDisabled();
    } finally {
      await view.close();
    }
  },
);

test("offline reconnect with a replaced client retains the chosen app and path without retrying the old launch", async () => {
  const defaultApps = await originalClient.listStreamApps.getMockImplementation()!();
  const apps = {
    sources: [
      ...defaultApps.sources,
      { ...defaultApps.sources[0]!, sourceId: "second-editor", title: "Second editor" },
    ],
  };
  originalClient.listStreamApps.mockResolvedValueOnce(apps);
  const pending = deferred<{ result: { status: string } }>();
  originalClient.launchStreamApp.mockImplementationOnce(() => pending.promise);
  const view = await mount();
  try {
    await page.getByRole("button", { name: "Open in Photoshop…", exact: true }).click();
    await page.getByRole("button", { name: "Application (Photoshop)", exact: true }).click();
    await page.getByText("Second editor", { exact: true }).click();
    await page
      .getByRole("textbox", { name: "Document path", exact: true })
      .fill("drafts/reconnected.psd");
    await page.getByTestId("project-tool-confirm").click();
    await expect.poll(() => originalClient.launchStreamApp.mock.calls.length).toBe(1);
    fixture.connected = false;
    fixture.clientAvailable = false;
    fixture.workspaceAvailable = false;
    fixture.owner = false;
    fixture.supported = false;
    await view.render();
    await expect.element(page.getByTestId("project-tools-sheet")).not.toBeInTheDocument();
    const oldListCalls = originalClient.listStreamApps.mock.calls.length;
    const replacement = {
      ...originalClient,
      listStreamApps: vi.fn(async () => apps),
      listDirectory: vi.fn(originalClient.listDirectory.getMockImplementation()!),
      launchStreamApp: vi.fn(async () => ({ result: { status: "started" } })),
    };
    fixture.client = replacement;
    await view.render();
    expect(replacement.listStreamApps).not.toHaveBeenCalled();
    expect(replacement.listDirectory).not.toHaveBeenCalled();
    await act(async () => pending.resolve({ result: { status: "started" } }));
    expect(fixture.opened).not.toHaveBeenCalled();
    expect(originalClient.listStreamApps).toHaveBeenCalledTimes(oldListCalls);
    fixture.clientAvailable = true;
    fixture.owner = true;
    fixture.supported = true;
    fixture.connected = true;
    await view.render();
    await expect.element(page.getByTestId("project-tools-open")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("project-tools-sheet")).not.toBeInTheDocument();
    expect(replacement.listStreamApps).not.toHaveBeenCalled();
    expect(replacement.listDirectory).not.toHaveBeenCalled();
    expect(replacement.launchStreamApp).not.toHaveBeenCalled();
    fixture.workspaceAvailable = true;
    await view.render();
    await expect
      .element(page.getByRole("button", { name: "Application (Second editor)", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Document path", exact: true }))
      .toHaveValue("drafts/reconnected.psd");
    expect(replacement.launchStreamApp).not.toHaveBeenCalled();
    await page.getByTestId("project-tool-confirm").click();
    await expect.poll(() => fixture.opened.mock.calls.length).toBe(1);
    expect(replacement.launchStreamApp).toHaveBeenCalledWith("second-editor", {
      projectId: "design-project",
      workspaceId: "design-worktree",
      relativePath: "drafts/reconnected.psd",
    });
  } finally {
    await view.close();
  }
});

test.each(["unavailable", "transport"])(
  "%s launch result asks the user to check the computer before retrying",
  async (failure) => {
    if (failure === "unavailable")
      fixture.client.launchStreamApp.mockResolvedValueOnce({
        result: { status: "denied", code: "STREAM_UNAVAILABLE" },
      });
    else
      fixture.client.launchStreamApp.mockRejectedValueOnce(new Error("private transport detail"));
    const view = await mount();
    try {
      await page.getByRole("button", { name: "Open in Photoshop…", exact: true }).click();
      const input = page.getByRole("textbox", { name: "Document path", exact: true });
      await input.fill("drafts/unknown-result.psd");
      await page.getByTestId("project-tool-confirm").click();
      const alert = page.getByRole("alert");
      await expect.element(alert).toHaveTextContent("Could not confirm the application opened");
      await expect.element(alert).toHaveTextContent("Check it on the computer before retrying");
      await expect
        .element(alert)
        .toHaveTextContent(
          failure === "unavailable" ? "STREAM_UNAVAILABLE" : "PROJECT_TOOL_OPEN_FAILED",
        );
      expect(alert.element().textContent).not.toContain("private transport detail");
      await expect.element(input).toHaveValue("drafts/unknown-result.psd");
      await page.getByTestId("project-tools-more").click();
      await expect
        .element(page.getByRole("menuitem", { name: "Manage applications", exact: true }))
        .toBeVisible();
      expect(fixture.client.launchStreamApp).toHaveBeenCalledTimes(1);
      expect(fixture.opened).not.toHaveBeenCalled();
    } finally {
      await view.close();
    }
  },
);
test("dismissal does not launch and revoked owner access removes pending UI", async () => {
  const view = await mount();
  try {
    await page.getByRole("button", { name: "Open in Photoshop…", exact: true }).click();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: "Open project in…", exact: true }))
      .toBeVisible();
    expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
    fixture.owner = false;
    await view.render();
    await expect.element(page.getByTestId("project-tools-open")).not.toBeInTheDocument();
  } finally {
    await view.close();
  }
});

test.each([320, 390, 1280])(
  "review keeps secondary actions behind More options and preserves the document at %spx",
  async (width) => {
    await page.viewport(width, 900);
    const view = await mount();
    vi.mocked(router.push).mockClear();
    try {
      await page.getByTestId("project-tools-open").click();
      await expect.element(page.getByText("Open an application", { exact: true })).toBeVisible();
      await expect
        .element(page.getByRole("menuitem", { name: /^Make preferred/ }))
        .not.toBeInTheDocument();
      await expect.element(page.getByTestId("project-tool-add")).not.toBeInTheDocument();
      await expect
        .element(page.getByTestId("project-tool-confirm"))
        .toHaveTextContent("Open application");
      const path = page.getByRole("textbox", { name: "Document path", exact: true });
      await path.fill("drafts/keep through options.psd");
      await page.getByTestId("project-tools-more").click();
      await page.getByRole("menuitem", { name: /^Make preferred/ }).click();
      await expect.element(path).toHaveValue("drafts/keep through options.psd");
      expect(
        useProjectToolPreferences.getState().byProject[JSON.stringify(["host", "design-project"])]
          .preferred,
      ).toBe("photoshop");
      expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
      expect(fixture.client.registerProjectToolApp).not.toHaveBeenCalled();
      await page.getByTestId("project-tools-more").click();
      await page.getByRole("menuitem", { name: "Manage applications", exact: true }).click();
      await expect.poll(() => vi.mocked(router.push).mock.calls.length).toBe(1);
      expect(vi.mocked(router.push).mock.calls[0][0]).toBe("/settings/hosts/host/remote-desktop");
      await expect.element(page.getByTestId("project-tool-confirm")).not.toBeInTheDocument();
      expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
    } finally {
      await view.close();
    }
  },
);

test("Quick Access review shows an identical project and worktree name once", async () => {
  await page.viewport(1280, 900);
  const previousName = fixture.workspace.name;
  fixture.workspace.name = fixture.workspace.projectDisplayName;
  const view = await mountQuickAccess();
  try {
    await page.getByRole("button", { name: "Open a project in an application…" }).click();
    await page
      .getByRole("button", {
        name: `${fixture.workspace.projectDisplayName} · ${fixture.workspace.name}`,
      })
      .click();
    await expect
      .element(
        page.getByText(`${fixture.workspace.projectDisplayName} · Design workstation`, {
          exact: true,
        }),
      )
      .toBeVisible();
    expect(fixture.client.launchStreamApp).not.toHaveBeenCalled();
  } finally {
    fixture.workspace.name = previousName;
    await view.close();
  }
});
