import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { Platform } from "react-native";
import { i18n } from "@/i18n/i18next";
import { RemoteAppsSection } from "./launcher";

const fixture = vi.hoisted(() => ({
  supported: true,
  connection: { type: "directTcp", endpoint: "192.168.1.9:6767" },
  sources: [
    { sourceId: "unity-game", kind: "unity-project", title: "My Game" },
    { sourceId: "notes-doc", kind: "file", title: "Notes" },
  ] as Array<{
    sourceId: string;
    kind: string;
    title: string;
    projectIds?: string[];
    available?: boolean;
    launchAvailable?: boolean;
  }>,
  list: vi.fn(async () => ({ requestId: "list-1", sources: fixture.sources })),
  launch: vi.fn(async (_sourceId: string) => ({ result: { status: "started" as const } })),
  open: vi.fn(),
}));

vi.mock("./policy", async (importOriginal) => {
  const policy = await importOriginal<typeof import("./policy")>();
  return {
    ...policy,
    REMOTE_APP_IOS_V1_DISABLED: !policy.isSpecificAppStreamAvailable("ios"),
  };
});

vi.mock("@/projects/host-projects", () => ({
  useHostProjects: () => [
    { projectName: "Game", hosts: [{ serverId: "srv-local", projectId: "game" }] },
    {
      projectName: "Tools and shared utilities for the game development project",
      hosts: [{ serverId: "srv-local", projectId: "tools" }],
    },
    { projectName: "Docs", hosts: [{ serverId: "srv-local", projectId: "docs" }] },
  ],
  getHostProjectId: (
    project: { hosts: Array<{ serverId: string; projectId: string }> },
    serverId: string,
  ) => project.hosts.find((host) => host.serverId === serverId)?.projectId ?? null,
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => fixture.supported }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => ({ listStreamApps: fixture.list, launchStreamApp: fixture.launch }),
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeSnapshot: () => ({ activeConnection: fixture.connection }),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    withUnistyles: (component: unknown) => component,
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
  };
});

beforeAll(async () => {
  await i18n.changeLanguage("en");
});
beforeEach(() => {
  fixture.sources = [
    { sourceId: "unity-game", kind: "unity-project", title: "My Game" },
    { sourceId: "notes-doc", kind: "file", title: "Notes" },
  ];
  fixture.supported = true;
  fixture.connection = { type: "directTcp", endpoint: "192.168.1.9:6767" };
  fixture.list.mockClear();
  fixture.open.mockClear();
  fixture.launch.mockReset();
  fixture.launch.mockResolvedValue({ result: { status: "started" } });
});

test("Quick Access keeps many apps scrollable, searches names, and opens once", async () => {
  await page.viewport(390, 700);
  fixture.sources = Array.from({ length: 30 }, (_, index) => ({
    sourceId: `app-${index}`,
    kind: "file",
    title: `Saved App ${index}`,
  }));
  const { container, root } = await render(
    <RemoteAppsSection serverId="srv-local" onOpen={fixture.open} searchable quickAccess />,
  );
  container.style.cssText = "width:390px;max-width:100%;background:#171717";
  const list = container.querySelector('[data-testid="remote-apps-section"] [style*="max-height"]');
  expect(list).not.toBeNull();
  expect(page.getByLabelText("Open Saved App 29")).toBeVisible();
  await page.screenshot({
    path: "../../../../.vitest-screenshots/remote-desktop-quick-access-390.png",
  });
  await page.getByLabelText("Search Quick Access apps").fill("  APP 29  ");
  expect(page.getByLabelText("Open Saved App 29")).toBeVisible();
  expect(page.getByLabelText("Open Saved App 28")).not.toBeInTheDocument();
  await page.getByLabelText("Open Saved App 29").click();
  expect(fixture.open).toHaveBeenCalledTimes(1);
  await page.getByLabelText("Search Quick Access apps").fill("missing");
  expect(page.getByText("No Quick Access apps match this search.")).toBeVisible();
  await act(async () => root.unmount());
});

async function render(element: React.ReactElement) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(element);
  });
  await act(async () => {});
  return { container, root };
}

test.each([539, 320])("Remote apps text shares a leading rail at %ipx", async (width) => {
  await page.viewport(width, 700);
  fixture.sources = [
    {
      sourceId: "github",
      kind: "command",
      title: "GitHub Desktop",
      available: false,
      launchAvailable: true,
    },
    {
      sourceId: "unity",
      kind: "unity-project",
      title: "Unity project with a long descriptive app name",
      available: false,
      launchAvailable: true,
    },
  ];
  const { container, root } = await render(
    <RemoteAppsSection serverId="srv-local" projectId="game" onOpen={fixture.open} />,
  );
  container.style.cssText = `width:${width}px;max-width:100%;background:#1b1f20`;
  try {
    await expect.element(page.getByRole("button", { name: "Start GitHub Desktop" })).toBeVisible();
    for (const source of fixture.sources) {
      const button = page.getByRole("button", { name: `Start ${source.title}` }).element();
      const title = page.getByText(source.title, { exact: true }).element();
      const detail = title.nextElementSibling!;
      const titleInk = document.createRange();
      titleInk.selectNodeContents(title);
      const detailInk = document.createRange();
      detailInk.selectNodeContents(detail);
      expect(
        Math.abs(titleInk.getClientRects()[0]!.left - detailInk.getClientRects()[0]!.left),
      ).toBeLessThanOrEqual(1);
      expect(title.getBoundingClientRect().right).toBeLessThanOrEqual(
        button.getBoundingClientRect().left,
      );
      expect(detail.getBoundingClientRect().right).toBeLessThanOrEqual(
        button.getBoundingClientRect().left,
      );
      expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(width);
    }
    await page.screenshot({
      path: `../../../../.vitest-screenshots/remote-apps-alignment-${width}.png`,
    });
    expect(fixture.launch).not.toHaveBeenCalled();
    fixture.sources = [{ ...fixture.sources[0]!, available: true }];
    await page.getByRole("button", { name: "Start GitHub Desktop" }).click();
    await vi.waitFor(() =>
      expect(fixture.open).toHaveBeenCalledExactlyOnceWith(fixture.sources[0], true),
    );
    expect(fixture.launch).toHaveBeenCalledExactlyOnceWith("github");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("lists granted sources and opens the selected one", async () => {
  const { container, root } = await render(
    <RemoteAppsSection serverId="srv-local" onOpen={fixture.open} />,
  );
  expect(container.querySelector('[data-testid="remote-apps-section"]')).not.toBeNull();
  await expect.element(page.getByText("My Game")).toBeVisible();
  await expect.element(page.getByText("Notes")).toBeVisible();

  await page.getByLabelText("Open My Game").click();
  expect(fixture.open).toHaveBeenCalledWith(fixture.sources[0], true);
  await act(async () => root.unmount());
});

test("an empty Quick Access list keeps search and installed discovery reachable", async () => {
  fixture.sources = [];
  const changed = vi.fn();
  const { root } = await render(
    <RemoteAppsSection
      serverId="srv-local"
      onOpen={fixture.open}
      searchable
      quickAccess
      onSearchQueryChange={changed}
    >
      <div>Installed application discovery</div>
    </RemoteAppsSection>,
  );
  await expect
    .element(page.getByText("No Quick Access apps are saved on this computer."))
    .toBeVisible();
  await page.getByLabelText("Search Quick Access apps").fill("Blender");
  expect(changed).toHaveBeenLastCalledWith("Blender");
  await expect.element(page.getByText("Installed application discovery")).toBeVisible();
  expect(fixture.launch).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});

test("distinguishes a failed Quick Access check from no saved apps", async () => {
  fixture.list.mockRejectedValueOnce(new Error("offline"));
  const { root } = await render(
    <RemoteAppsSection serverId="srv-local" onOpen={fixture.open} searchable quickAccess />,
  );
  await expect
    .element(page.getByText("Quick Access apps could not be checked. Reconnect and try again."))
    .toBeVisible();
  expect(
    page.getByText("No Quick Access apps are saved on this computer."),
  ).not.toBeInTheDocument();
  await act(async () => root.unmount());
});

test("lists a saved app without a capture window and prevents opening it", async () => {
  fixture.sources = [{ sourceId: "unity", kind: "file", title: "Unity", available: false }];
  const { root } = await render(
    <RemoteAppsSection serverId="srv-local" onOpen={fixture.open} quickAccess />,
  );
  await expect.element(page.getByText("Unity", { exact: true })).toBeVisible();
  const row = page.getByRole("button", { name: "Unity is not open on this computer" });
  await expect.element(row).toBeDisabled();
  await expect
    .element(page.getByText("Open this app on the computer to make it available."))
    .toBeVisible();
  expect(fixture.open).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});

test("late icon and app metadata from another computer cannot replace the selected computer", async () => {
  let resolveOld!: (result: { requestId: string; sources: typeof fixture.sources }) => void;
  fixture.list.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
  );
  const { container, root } = await render(
    <RemoteAppsSection serverId="old-host" onOpen={fixture.open} quickAccess />,
  );
  fixture.sources = [{ sourceId: "new-app", kind: "file", title: "Selected computer app" }];
  await act(async () =>
    root.render(<RemoteAppsSection serverId="new-host" onOpen={fixture.open} quickAccess />),
  );
  await expect.element(page.getByText("Selected computer app", { exact: true })).toBeVisible();
  await act(async () =>
    resolveOld({
      requestId: "old",
      sources: [{ sourceId: "old-app", kind: "file", title: "Previous computer app" }],
    }),
  );
  expect(container.textContent).not.toContain("Previous computer app");
  await expect.element(page.getByText("Selected computer app", { exact: true })).toBeVisible();
  await act(async () => root.unmount());
  container.remove();
});

test("renders nothing when the host does not advertise remote apps", async () => {
  fixture.supported = false;
  const { container, root } = await render(
    <RemoteAppsSection serverId="srv-local" onOpen={fixture.open} />,
  );
  expect(container.querySelector('[data-testid="remote-apps-section"]')).toBeNull();
  expect(fixture.list).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});

test("on an Apple LAN-only platform a relay host offers no rows", async () => {
  fixture.connection = { type: "relay", endpoint: "relay.lyrestudio.net" };
  const { container, root } = await render(
    <RemoteAppsSection serverId="srv-local" onOpen={fixture.open} appleLanOnly />,
  );
  expect(container.querySelector('[data-testid="remote-apps-section"]')).not.toBeNull();
  expect(container.textContent).toContain("local network");
  expect(fixture.list).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});

test("iPhone lists and opens granted Quick Access apps on LAN", async () => {
  const { container, root } = await render(
    <RemoteAppsSection
      serverId="srv-local"
      onOpen={fixture.open}
      quickAccess
      searchable
      appleLanOnly
    />,
  );
  try {
    await page.getByRole("button", { name: "Open My Game" }).click();
    expect(fixture.list).toHaveBeenCalled();
    expect(fixture.open).toHaveBeenCalledWith(fixture.sources[0], true);
    expect(container.textContent).not.toContain("unavailable on iPhone");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("iPhone explicitly starts a host-advertised closed app and opens its fresh window", async () => {
  const previousPlatform = Object.getOwnPropertyDescriptor(Platform, "OS");
  Object.defineProperty(Platform, "OS", { configurable: true, value: "ios" });
  await page.viewport(390, 844);
  fixture.sources = [
    { sourceId: "notes", kind: "file", title: "Notes", available: false, launchAvailable: true },
  ];
  const { container, root } = await render(
    <RemoteAppsSection
      serverId="srv-local"
      onOpen={fixture.open}
      quickAccess
      searchable
      appleLanOnly
    />,
  );
  try {
    expect(fixture.launch).not.toHaveBeenCalled();
    expect(fixture.open).not.toHaveBeenCalled();
    await expect.element(page.getByRole("button", { name: "Start Notes" })).toBeEnabled();
    container.style.cssText = "width:390px;max-width:100%;background:#171717";
    await page.screenshot({
      path: "../../../../../../../output/iphone-features-20261005/iphone-quick-access-390.png",
    });
    fixture.sources = [{ ...fixture.sources[0]!, available: true }];
    await page.getByRole("button", { name: "Start Notes" }).click();
    await vi.waitFor(() =>
      expect(fixture.open).toHaveBeenCalledExactlyOnceWith(fixture.sources[0], true),
    );
    expect(fixture.launch).toHaveBeenCalledExactlyOnceWith("notes");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    if (previousPlatform) Object.defineProperty(Platform, "OS", previousPlatform);
  }
});

test("desktop starts a closed app once, waits for its window, and opens the refreshed source", async () => {
  await page.viewport(390, 700);
  fixture.sources = [
    {
      sourceId: "github",
      kind: "command",
      title: "GitHub Desktop",
      available: false,
      launchAvailable: true,
    },
  ];
  let finish!: (value: { result: { status: "started" } }) => void;
  fixture.launch.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { container, root } = await render(
    <RemoteAppsSection serverId="remote" onOpen={fixture.open} searchable quickAccess />,
  );
  container.style.cssText = "width:390px;max-width:100%;background:#171717";
  const start = page.getByRole("button", { name: "Start GitHub Desktop" });
  await expect.element(start).toBeEnabled();
  await start.click();
  await expect.element(start).toBeDisabled();
  await expect.element(page.getByText("Starting...")).toBeVisible();
  expect(fixture.open).not.toHaveBeenCalled();
  await page.screenshot({ path: "../../../../.vitest-screenshots/quick-access-starting-390.png" });
  fixture.sources = [{ ...fixture.sources[0]!, available: true }];
  await act(async () => finish({ result: { status: "started" } }));
  await vi.waitFor(() =>
    expect(fixture.open).toHaveBeenCalledExactlyOnceWith(fixture.sources[0], true),
  );
  expect(fixture.launch).toHaveBeenCalledExactlyOnceWith("github");
  await act(async () => root.unmount());
});

test("a late launch response cannot open an app on a different selected computer", async () => {
  fixture.sources = [
    { sourceId: "app", kind: "file", title: "App", available: false, launchAvailable: true },
  ];
  let finish!: (value: { result: { status: "started" } }) => void;
  fixture.launch.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { root } = await render(
    <RemoteAppsSection serverId="old" onOpen={fixture.open} quickAccess />,
  );
  await page.getByRole("button", { name: "Start App" }).click();
  await act(async () =>
    root.render(<RemoteAppsSection serverId="new" onOpen={fixture.open} quickAccess />),
  );
  fixture.sources = [{ ...fixture.sources[0]!, available: true }];
  await act(async () => finish({ result: { status: "started" } }));
  expect(fixture.open).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});

test("failed launch retains the saved app and offers a retry with a redacted error", async () => {
  fixture.sources = [
    { sourceId: "app", kind: "file", title: "App", available: false, launchAvailable: true },
  ];
  fixture.launch.mockRejectedValueOnce(new Error("C:/private/secret"));
  const { container, root } = await render(
    <RemoteAppsSection serverId="remote" onOpen={fixture.open} quickAccess />,
  );
  await page.getByRole("button", { name: "Start App" }).click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Could not confirm the app started");
  await expect.element(page.getByRole("button", { name: "Start App" })).toBeEnabled();
  expect(container.textContent).not.toContain("private");
  expect(fixture.open).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});

test("project pickers include all-project apps and matching assignments while desktop keeps every app", async () => {
  fixture.sources = [
    {
      sourceId: "unity-game",
      kind: "unity-project",
      title: "My Game",
      projectIds: ["game", "tools"],
    },
    { sourceId: "notes-doc", kind: "file", title: "Notes" },
    { sourceId: "other-app", kind: "command", title: "Other app", projectIds: ["other"] },
  ];
  const { container, root } = await render(
    <RemoteAppsSection serverId="srv-local" projectId="game" onOpen={fixture.open} quickAccess />,
  );
  await expect.element(page.getByTestId("quick-access-app-unity-game")).toBeVisible();
  await expect.element(page.getByTestId("quick-access-app-notes-doc")).toBeVisible();
  expect(container.querySelector('[data-testid="quick-access-app-other-app"]')).toBeNull();
  await act(async () =>
    root.render(
      <RemoteAppsSection
        serverId="srv-local"
        projectId="other"
        onOpen={fixture.open}
        quickAccess
      />,
    ),
  );
  expect(container.querySelector('[data-testid="quick-access-app-unity-game"]')).toBeNull();
  await expect.element(page.getByTestId("quick-access-app-other-app")).toBeVisible();
  await act(async () =>
    root.render(<RemoteAppsSection serverId="srv-local" onOpen={fixture.open} quickAccess />),
  );
  await expect.element(page.getByTestId("quick-access-app-unity-game")).toBeVisible();
  await expect.element(page.getByTestId("quick-access-app-other-app")).toBeVisible();
  await act(async () => root.unmount());
  container.remove();
});

test("an empty project picker does not claim the computer has no saved apps", async () => {
  fixture.sources = [
    { sourceId: "unity-game", kind: "unity-project", title: "My Game", projectIds: ["game"] },
  ];
  const { container, root } = await render(
    <RemoteAppsSection serverId="srv-local" projectId="other" onOpen={fixture.open} />,
  );
  await expect
    .element(page.getByText("No streamable apps are available for this project."))
    .toBeVisible();
  expect(container.textContent).not.toContain("No streamable apps are configured on this host.");
  await act(async () => root.unmount());
  container.remove();
});

test("computer-wide Quick Access names each app's project scope without leaking ids", async () => {
  fixture.sources = [
    { sourceId: "notes-doc", kind: "file", title: "Notes" },
    {
      sourceId: "unity-game",
      kind: "unity-project",
      title: "My Game",
      projectIds: ["game", "tools", "docs"],
    },
    { sourceId: "private-app", kind: "command", title: "Private app", projectIds: [] },
    {
      sourceId: "stale-app",
      kind: "file",
      title: "Stale app",
      projectIds: ["game", "hidden-project-id"],
    },
  ];
  const { container, root } = await render(
    <RemoteAppsSection serverId="srv-local" onOpen={fixture.open} searchable quickAccess />,
  );
  await expect
    .element(page.getByTestId("stream-app-scope-notes-doc"))
    .toHaveTextContent("All projects");
  await expect
    .element(page.getByTestId("stream-app-scope-unity-game"))
    .toHaveTextContent("Game, Tools and shared utilities for the game development project+1 more");
  await expect
    .element(page.getByTestId("stream-app-scope-private-app"))
    .toHaveTextContent("Other projects only");
  await expect
    .element(page.getByTestId("stream-app-scope-stale-app"))
    .toHaveTextContent("Game· 1 unavailable project");
  expect(container.textContent).not.toContain("hidden-project-id");
  await expect
    .element(page.getByRole("button", { name: "Open My Game, Game, Tools" }))
    .toHaveAccessibleName(
      "Open My Game, Game, Tools and shared utilities for the game development project, Docs",
    );
  await page.getByRole("button", { name: "Open Private app, Other projects only" }).click();
  expect(fixture.open).toHaveBeenCalledWith(fixture.sources[2], true);
  await act(async () =>
    root.render(
      <RemoteAppsSection serverId="srv-local" projectId="game" onOpen={fixture.open} quickAccess />,
    ),
  );
  await expect.element(page.getByTestId("quick-access-app-unity-game")).toBeVisible();
  expect(container.querySelector('[data-testid^="stream-app-scope-"]')).toBeNull();
  await act(async () => root.unmount());
  container.remove();
});

test("an empty computer-wide Quick Access list offers Add apps instead of an empty search", async () => {
  fixture.sources = [];
  const addApps = vi.fn();
  const { root } = await render(
    <RemoteAppsSection
      serverId="srv-local"
      onOpen={fixture.open}
      searchable
      quickAccess
      onAddApps={addApps}
    />,
  );
  await expect.element(page.getByTestId("quick-access-empty")).toBeVisible();
  await expect
    .element(page.getByText("No Quick Access apps are saved on this computer."))
    .toBeVisible();
  expect(page.getByLabelText("Search Quick Access apps").elements()).toHaveLength(0);
  await page.getByRole("button", { name: "Add apps" }).click();
  expect(addApps).toHaveBeenCalledTimes(1);
  expect(fixture.launch).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});

test.each([
  { width: 1024, perRow: 4 },
  { width: 390, perRow: 2 },
])("Quick Access apps are tiles, $perRow to a row at $width px", async ({ width, perRow }) => {
  await page.viewport(width, 800);
  fixture.sources = Array.from({ length: 4 }, (_, index) => ({
    sourceId: `tile-${index}`,
    kind: "file",
    title: `Tile app ${index}`,
  }));
  const { container, root } = await render(
    <RemoteAppsSection serverId="srv-local" onOpen={fixture.open} searchable quickAccess />,
  );
  container.style.cssText = `width:${width - 32}px;padding:0 16px`;
  await expect.element(page.getByTestId("quick-access-app-tile-3")).toBeVisible();
  await expect.element(page.getByLabelText("Search Quick Access apps")).toBeVisible();
  await expect
    .poll(() => {
      const tops = fixture.sources.map((source) =>
        Math.round(
          page.getByTestId(`quick-access-app-${source.sourceId}`).element().getBoundingClientRect()
            .top,
        ),
      );
      return tops.filter((top) => top === tops[0]).length;
    })
    .toBe(perRow);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  await page.getByRole("button", { name: "Open Tile app 2" }).click();
  expect(fixture.open).toHaveBeenCalledExactlyOnceWith(fixture.sources[2], true);
  await act(async () => root.unmount());
  container.remove();
});
