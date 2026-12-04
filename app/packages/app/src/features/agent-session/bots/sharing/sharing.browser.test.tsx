import { withComposerTestDouble } from "../testing/composer-test-double";
import React, { act, useMemo, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  SharedSongSpecialist,
  SongSpecialistsRequest,
} from "@getpaseo/protocol/song-specialists";
import { DotsWorkspace } from "../workspace";
import { createDotsRepository } from "../repository";
import { emptyDotsData } from "../model";
import { BotsSpecialistSharing } from "./settings";
import { BotsSharedSpecialists } from "./library";
import { addSharedBotsCopy, type BotsSharingPorts } from "./model";
import { CommandCenterProvider } from "@/command-center/provider";
import type { DotsWorkspaceActions } from "../dot-home";
import type { SelectFieldProps } from "@/components/ui/select-field";

const appearance = vi.hoisted(() => ({ mode: "light" }));
// The browser harness stubs native sheets; retain the actual picker through its web popover.
vi.mock("@/components/ui/select-field", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui/select-field")>();
  return {
    ...actual,
    SelectField: function BrowserSelectField<T>(props: SelectFieldProps<T>) {
      return <actual.SelectField {...props} compactMode="popover" />;
    },
  };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet } = await import("react-native");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...StyleSheet,
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});
vi.mock("react-native-svg", async () => {
  const reactModule = await import("react");
  const components = Object.fromEntries(
    [
      "Svg",
      "Path",
      "Circle",
      "G",
      "Line",
      "Rect",
      "Polyline",
      "Polygon",
      "Ellipse",
      "Defs",
      "ClipPath",
    ].map((name) => {
      const Component = ({
        children,
        testID,
        ...props
      }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
        reactModule.createElement(
          name === "ClipPath" ? "clipPath" : name.toLowerCase(),
          { ...props, "data-testid": testID },
          children,
        );
      return [name, Component];
    }),
  );
  // The shared stand-in supplies the elements these hand-made ones leave out (SvgXml and others).
  // The global alias points react-native-svg at this stand-in, so a plain import here resolves back
  // to this mock and never settles; read the real stand-in instead.
  const stub = await vi.importActual<Record<string, unknown>>(
    "../../../../../test-stubs/react-native-svg",
  );
  return { ...stub, ...components, default: components.Svg };
});
vi.mock("react-i18next", async (importOriginal) => {
  const t = (key: string, values: Record<string, string> = {}) =>
    key === "common.actions.close"
      ? "Close"
      : (values.defaultValue ?? key).replace(
          /\{\{(\w+)\}\}/gu,
          (_match, name: string) => values[name] ?? name,
        );
  return {
    ...(await importOriginal<typeof import("react-i18next")>()),
    useTranslation: () => ({ t }),
  };
});
function noop() {}

test.each([
  [1440, "light"],
  // The compact Bots layout has no sidebar (its menu button returns to the overview), so the
  // shared library is exercised at the narrow desktop width where the sidebar exists.
  [1000, "dark"],
] as const)(
  "Owner shares a private specialist and another device adds it at %s %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1000);
    let stored: string | null = null;
    const repository = createDotsRepository({
      getItem: async () => stored,
      setItem: async (_key, value) => {
        stored = value;
      },
      removeItem: async () => {
        stored = null;
      },
    });
    await repository.load();
    repository.change(() => ({
      ...emptyDotsData(),
      selectedDotId: "researcher",
      dots: [
        {
          id: "researcher",
          name: "Amble Community Researcher",
          instructions: "Find useful discussions. Draft helpful replies; never post.",
          spaceId: null,
        },
      ],
      tasks: { researcher: "Preserve my unfinished request" },
    }));
    await repository.flush();
    let shared: SharedSongSpecialist | null = null;
    let canManage = true;
    const confirm = vi.fn(async () => true);
    const request = vi.fn(async (_serverId: string, value: SongSpecialistsRequest) => {
      if (value.action === "publish")
        shared = {
          id: value.id,
          name: value.name,
          instructions: value.instructions,
          minimumRole: value.minimumRole,
          projectId: value.projectId,
          shared: true,
          revision: value.expectedRevision + 1,
        };
      if (value.action === "unpublish" && shared)
        shared = { ...shared, shared: false, revision: value.expectedRevision + 1 };
      return { canManage, records: shared ? [shared] : [] };
    });
    const hosts = [{ serverId: "host", label: "Work computer", available: true }];
    const ports: BotsSharingPorts = {
      request,
      confirm,
      createId: () => crypto.randomUUID(),
      projects: async () => [{ id: "project", name: "Approved project" }],
      add: async (record) => {
        repository.change((data) => addSharedBotsCopy(data, record, "device-copy"));
        await repository.flush();
      },
    };
    function Fixture({ active = true }: { active?: boolean }) {
      const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
      const [configuredPorts] = useState(() => ports);
      const [configuredHosts] = useState(() => hosts);
      const actions = useMemo<DotsWorkspaceActions>(
        () =>
          withComposerTestDouble(
            {
              change: repository.change,
              createId: () => crypto.randomUUID(),
              prepareChat: noop,
              confirm,
              renderSharingControls: (dot, visible) => (
                <BotsSpecialistSharing
                  dot={dot}
                  active={visible}
                  ports={configuredPorts}
                  hosts={configuredHosts}
                />
              ),
              renderSharedSpecialists: (visible) => (
                <BotsSharedSpecialists
                  active={visible}
                  ports={configuredPorts}
                  hosts={configuredHosts}
                />
              ),
            },
            () => repository.getSnapshot().data,
          ),
        [configuredPorts, configuredHosts],
      );
      return (
        // The workspace's shortcuts and menus come from the app's command center.
        <CommandCenterProvider>
          <DotsWorkspace
            active={active}
            snapshot={snapshot}
            actions={actions}
            retry={noop}
            copyBackup={noop}
            reloadSaved={noop}
          />
        </CommandCenterProvider>
      );
    }
    const container = document.createElement("div");
    document.body.append(container);
    Object.assign(container.style, {
      height: "100vh",
      display: "flex",
      background: mode === "dark" ? "#111" : "#fff",
    });
    const root = createRoot(container);
    const click = async (name: string) => page.getByRole("button", { name, exact: true }).click();
    const openNavigation = async () => {
      if (width < 900) await click("Toggle Bots navigation");
    };
    try {
      await act(async () => root.render(<Fixture active={false} />));
      expect(request).not.toHaveBeenCalled();
      await act(async () => root.render(<Fixture />));
      // The Bots overview's row menu holds Edit settings; the sidebar's roster menu does not.
      await page
        .getByTestId("song-bots-overview")
        .getByRole("button", { name: "More actions for Amble Community Researcher", exact: true })
        .click();
      await page
        .getByRole("menuitem", { name: "Edit Amble Community Researcher settings", exact: true })
        .click();
      await click("Share on computer (Choose a computer)");
      await page.getByRole("button", { name: "Work computer", exact: true }).click();
      await expect
        .element(page.getByRole("button", { name: "Share specialist", exact: true }))
        .toBeEnabled();
      expect(request.mock.calls.some(([, value]) => value.action === "publish")).toBe(false);
      // The Developer audience is retired: no access choice is offered, only Full Access.
      expect(page.getByText("Who can access", { exact: false }).elements()).toHaveLength(0);
      await click("Share specialist");
      await expect.poll(() => shared?.shared).toBe(true);
      expect(shared).toMatchObject({ minimumRole: "owner", projectId: null });
      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining("Chats, credentials") }),
      );
      await expect
        .element(
          page.getByText("Specialist shared. Later local edits require Update shared specialist.", {
            exact: true,
          }),
        )
        .toBeVisible();
      await page.screenshot({
        path: `../../../../../../../../output/song-account-default-20261023/explicit-settings-${width}-${mode}.png`,
      });
      await click("Stop sharing");
      await expect.poll(() => shared?.shared).toBe(false);
      await click("Share specialist");
      await expect.poll(() => shared?.shared).toBe(true);
      await click("Done");
      await openNavigation();
      await click("Refresh shared specialists");
      await expect
        .element(
          page.getByRole("button", {
            name: "Add shared specialist: Amble Community Researcher",
            exact: true,
          }),
        )
        .toBeVisible();
      await page.screenshot({
        path: `../../../../../../../../output/song-account-default-20261023/explicit-library-${width}-${mode}.png`,
      });
      canManage = false;
      await click("Add shared specialist: Amble Community Researcher");
      await expect.poll(() => repository.getSnapshot().data.dots.length).toBe(2);
      expect(repository.getSnapshot().data.tasks.researcher).toBe("Preserve my unfinished request");
      expect(repository.getSnapshot().data.dots[1]?.policy).toEqual({
        research: false,
        memory: false,
        connectedApps: false,
        learning: false,
      });
      const calls = request.mock.calls.length;
      await act(async () => root.render(<Fixture active={false} />));
      await new Promise((resolve) => setTimeout(resolve, 80));
      expect(request).toHaveBeenCalledTimes(calls);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test("source access is rechecked after confirmation; a revoked definition cannot be added", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 900);
  const record: SharedSongSpecialist = {
    id: "source",
    name: "Shared researcher",
    instructions: "Draft only.",
    minimumRole: "developer",
    projectId: "project",
    shared: true,
    revision: 1,
  };
  let available = true;
  const add = vi.fn(async () => {});
  const ports: BotsSharingPorts = {
    add,
    createId: () => "copy",
    projects: async () => [],
    confirm: async () => {
      available = false;
      return true;
    },
    request: async () => ({ canManage: false, records: available ? [record] : [] }),
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  function RevokedFixture() {
    const [configuredPorts] = useState(() => ports);
    const [configuredHosts] = useState(() => [
      { serverId: "host", label: "Work computer", available: true },
    ]);
    return <BotsSharedSpecialists active hosts={configuredHosts} ports={configuredPorts} />;
  }
  try {
    await act(async () => root.render(<RevokedFixture />));
    await expect.element(page.getByText("SHARED", { exact: true })).not.toBeInTheDocument();
    await page
      .getByRole("button", { name: "Add shared specialist: Shared researcher", exact: true })
      .click();
    await expect
      .element(
        page.getByText(
          "This specialist is no longer shared with your access level. SONG_SPECIALISTS_DENIED",
          { exact: true },
        ),
      )
      .toBeVisible();
    expect(add).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("shared bots from every computer stay in one list without device labels", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 900);
  const shared = (id: string, name: string): SharedSongSpecialist => ({
    id,
    name,
    instructions: "",
    minimumRole: "owner",
    projectId: null,
    revision: 1,
    shared: true,
  });
  const recordsByHost: Record<string, SharedSongSpecialist[]> = {
    laptop: [shared("one", "Laptop researcher")],
    mac: [shared("two", "Mac reviewer")],
  };
  const ports: BotsSharingPorts = {
    add: async () => {},
    createId: () => "copy",
    projects: async () => [],
    confirm: async () => false,
    request: async (serverId) => ({ canManage: false, records: recordsByHost[serverId] ?? [] }),
  };
  const hosts = [
    { serverId: "laptop", label: "Laptop", available: true },
    { serverId: "mac", label: "Studio Mac", available: true },
  ];
  function Fixture() {
    const [configuredPorts] = useState(() => ports);
    const [configuredHosts] = useState(() => hosts);
    return <BotsSharedSpecialists active hosts={configuredHosts} ports={configuredPorts} />;
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Fixture />));
    await expect
      .element(page.getByRole("button", { name: "Add shared specialist: Laptop researcher" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Add shared specialist: Mac reviewer" }))
      .toBeVisible();
    await expect.element(page.getByText("Laptop", { exact: true })).not.toBeInTheDocument();
    await expect.element(page.getByText("Studio Mac", { exact: true })).not.toBeInTheDocument();
    await expect.element(page.getByText("SHARED", { exact: true })).not.toBeInTheDocument();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
