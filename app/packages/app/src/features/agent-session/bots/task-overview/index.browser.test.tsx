vi.mock("lucide-react-native", async () => await import("lucide-react"));
import React, { act, useRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BotsProjectTaskOverview } from "./index";
import { emptyDotsData, readDotsData } from "../model";
import { RetainedPanelActivity } from "@/components/retained-panel";
import type { BotsResponsibilityManagement } from "../responsibility-composition";
import { darkTheme as capturedDarkTheme, lightTheme as capturedLightTheme } from "@/styles/theme";

type ManagementProps = ComponentProps<typeof BotsResponsibilityManagement>;
const observed = vi.hoisted(() => new Map<string, ManagementProps>());
const taskFixture = vi.hoisted(() => ({ count: 1 }));
// Replace host inspection/transport assembly; render the real read-only task panel/model.
vi.mock("../responsibility-composition", async () => {
  const { BotsResponsibilitiesPanel } = await import("../responsibilities");
  const { fixture, record, selection } = await import("../responsibilities/test-fixture");
  return {
    BotsResponsibilityManagement: function FixtureManagement(props: ManagementProps) {
      const latest = useRef(props);
      latest.current = props;
      const [f] = useState(() =>
        fixture(
          Array.from({ length: taskFixture.count }, (_, index) =>
            record({
              id: `task-${index}`,
              name: index
                ? `Task ${index} with a long title that must fit a narrow phone without pushing actions outside the card`
                : "Review priority messages",
              status: index === 0 && taskFixture.count > 1 ? "blocked" : "working",
              progress: "Checking reviewed sources",
            }),
          ),
        ),
      );
      const [ports] = useState(() => ({ ...f.ports, isCurrent: () => latest.current.current() }));
      const [labels] = useState(() => ({
        computer: "Test computer",
        conversation: "Latest saved conversation",
      }));
      observed.set(props.chat!.draftId, props);
      return (
        <BotsResponsibilitiesPanel
          target={selection}
          labels={labels}
          ports={ports}
          active={props.visible}
          summary={props.summary}
          onManageTasks={props.onManageTasks}
          online
          supported
          sourcesSupported
          onClose={props.onClose}
        />
      );
    },
  };
});

function dataFixture() {
  const dot = (id: string, name: string) => ({ id, name, instructions: "", spaceId: null });
  const chat = (draftId: string, dotId: string, createdAt: number) => ({
    draftId,
    dotId,
    createdAt,
    pageId: null,
    title: draftId,
    serverId: "computer",
    workspaceId: "workspace",
    agentId: "agent",
  });
  return readDotsData({
    ...emptyDotsData(),
    dots: [
      dot("writer", "Writer with a long descriptive project assignment"),
      dot("reviewer", "Reviewer"),
      dot("other", "Unassigned bot"),
    ],
    projects: [
      { id: "project", name: "Release notes", dotIds: ["writer", "reviewer"], spaceId: null },
    ],
    chats: [
      chat("older", "writer", 1),
      chat("latest", "writer", 2),
      { ...chat("draft-only", "writer", 3), agentId: null },
      chat("other", "other", 4),
    ],
  });
}

test.each([
  [1200, "light"],
  [360, "dark"],
] as const)(
  "Tasks uses only assigned bots' latest bound chats and preserves scope at %ipx %s",
  async (width, mode) => {
    taskFixture.count = 1;
    appearance.mode = mode;
    observed.clear();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1000);
    const data = dataFixture();
    const project = data.projects![0];
    const latestChat = data.chats.find((entry) => entry.draftId === "latest")!;
    const emptyProject = { ...project, dotIds: [] };
    const openPanel = vi.fn();
    const container = document.createElement("div");
    container.style.cssText = "min-height:100vh;padding:16px;box-sizing:border-box";
    container.style.backgroundColor =
      mode === "dark" ? capturedDarkTheme.colors.background : capturedLightTheme.colors.background;
    document.body.append(container);
    const root = createRoot(container);
    const render = async (active = true, retained = true, empty = false) => {
      await act(async () =>
        root.render(
          <RetainedPanelActivity active={retained}>
            <BotsProjectTaskOverview
              data={data}
              project={empty ? emptyProject : project}
              active={active}
              openPanel={openPanel}
            />
          </RetainedPanelActivity>,
        ),
      );
    };
    try {
      await render();
      await expect
        .element(page.getByText("Checking reviewed sources", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByText("No saved agent conversation for this bot", { exact: true }))
        .toBeVisible();
      expect([...observed.keys()]).toEqual(["latest"]);
      expect(observed.get("latest")?.summary).toBe(true);
      expect(container.textContent).not.toContain("Unassigned bot");
      expect(container.textContent).not.toContain("New responsibility");
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path:
          "../../../../../../../../output/bot-tasks-redesign-20261107/tasks-" +
          width +
          "-" +
          mode +
          ".png",
      });
      await page.getByRole("button", { name: "Manage tasks", exact: true }).click();
      expect(openPanel).toHaveBeenLastCalledWith("responsibilities", "writer", "latest");
      openPanel.mockClear();
      await render(false);
      expect(observed.get("latest")?.current()).toBe(false);
      observed.get("latest")?.openConnections(latestChat);
      expect(openPanel).not.toHaveBeenCalled();
      await expect
        .element(page.getByRole("button", { name: "Manage tasks", exact: true }))
        .toBeDisabled();
      await render(true, false);
      expect(observed.get("latest")?.current()).toBe(false);
      observed.get("latest")?.openSchedules(latestChat);
      expect(openPanel).not.toHaveBeenCalled();
      await render(true, true, true);
      await expect
        .element(page.getByText("Assign a bot to see its tasks", { exact: true }))
        .toBeVisible();
      expect(container.textContent).not.toContain("Manage tasks");
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

function writerProject(data: ReturnType<typeof dataFixture>) {
  return { ...data.projects![0], dotIds: ["writer"] };
}

test.each([360, 1200])("empty and busy bot task cards stay actionable at %ipx", async (width) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.mode = "light";
  await page.viewport(width, 1100);
  const data = dataFixture();
  const project = writerProject(data);
  const openPanel = vi.fn();
  const container = document.createElement("div");
  container.style.cssText = "padding:16px;box-sizing:border-box";
  container.style.backgroundColor = capturedLightTheme.colors.background;
  document.body.append(container);
  const root = createRoot(container);
  try {
    for (const count of [0, 7]) {
      taskFixture.count = count;
      await act(async () =>
        root.render(
          <BotsProjectTaskOverview
            key={count}
            data={data}
            project={project}
            active
            openPanel={openPanel}
          />,
        ),
      );
      const primary = count ? "Manage tasks" : "Add a task";
      await expect.element(page.getByRole("button", { name: primary, exact: true })).toBeEnabled();
      await expect
        .element(page.getByRole("button", { name: "Refresh tasks", exact: true }))
        .toBeEnabled();
      if (count) {
        await expect.element(page.getByText("Needs attention · 1", { exact: true })).toBeVisible();
        await expect.element(page.getByText("Active tasks · 6", { exact: true })).toBeVisible();
        await expect.element(page.getByText("3 more tasks", { exact: true })).toBeVisible();
        expect(
          container.querySelectorAll('[data-testid="song-responsibilities-panel"]'),
        ).toHaveLength(1);
      } else {
        await expect.element(page.getByText("Give this bot a task", { exact: true })).toBeVisible();
        expect(container.textContent).not.toContain("Active tasks");
      }
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/bot-tasks-redesign-20261107/card-${count ? "many" : "empty"}-${width}-light.png`,
      });
      await page.getByRole("button", { name: primary, exact: true }).click();
      expect(openPanel).toHaveBeenLastCalledWith("responsibilities", "writer", "latest");
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
    taskFixture.count = 1;
    vi.unstubAllGlobals();
  }
});

const appearance = vi.hoisted(() => ({ mode: "light" }));
vi.mock("react-i18next", async (importOriginal) => {
  const t = (key: string, values?: Record<string, unknown>) =>
    key.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? name));
  return {
    ...(await importOriginal<typeof import("react-i18next")>()),
    useTranslation: () => ({ t }),
  };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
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
