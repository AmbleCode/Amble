import React, { act, createElement, StrictMode, type ElementType } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { TaskConnectionsPicker, type TaskConnectionsState } from "./picker";
import {
  DesignContextPanel,
  createDesignContextRepository,
  designContextScope,
  openDesignContext,
  type DesignContextRepository,
} from "@/features/knowledge-and-memory/design-context";
import { i18n } from "@/i18n/i18next";

const fixture = vi.hoisted(() => ({
  theme: "light",
  width: 1280,
  fontScale: 1,
  confirm: vi.fn(async () => false),
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => {
    const theme = fixture.theme === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.fontScale]),
      ),
    } as typeof theme;
  };
  return {
    StyleSheet: {
      ...NativeStyleSheet,
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
  };
});
vi.mock("expo-router", () => ({
  usePathname: () => "/",
  router: { push: vi.fn() },
  useRouter: () => ({ push: vi.fn() }),
}));

const mounts: { container: HTMLDivElement; root: Root }[] = [];
function mount(node: React.ReactNode) {
  const container = document.createElement("div");
  container.dataset.testid = "connections-design-surface";
  Object.assign(container.style, {
    width: `${Math.min(fixture.width, 620)}px`,
    boxSizing: "border-box",
    padding: "16px",
    background: fixture.theme === "dark" ? "#18181b" : "#fff",
  });
  document.body.append(container);
  const root = createRegistriesRoot(container);
  act(() => root.render(<StrictMode>{node}</StrictMode>));
  mounts.push({ container, root });
  return container;
}
const callbacks = () => ({
  onConfigure: vi.fn(),
  onOpenTools: vi.fn(),
  onOpenDocumentation: vi.fn(),
});
const configured = {
  name: "company-github",
  transport: "http" as const,
  command: null,
  host: "api.githubcopilot.com",
  url: "https://api.githubcopilot.com/mcp/readonly",
  envNames: [],
  headerNames: ["Authorization"],
  alwaysLoad: false,
};
beforeAll(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  for (const { root, container } of mounts.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  fixture.theme = "light";
  fixture.width = 1280;
  fixture.fontScale = 1;
  fixture.confirm.mockReset().mockResolvedValue(false);
});

test("connection discovery reviews real entries, opens read-only drafts, and exposes Figma eligibility", async () => {
  const handlers = callbacks();
  const container = mount(
    createElement(TaskConnectionsPicker, {
      computerName: "Studio",
      state: { kind: "ready", servers: [configured] },
      ...handlers,
    }),
  );
  expect(container.textContent).toContain("Authentication and availability are checked");
  await page.getByTestId("task-connection-configure-github").click();
  expect(handlers.onConfigure).toHaveBeenCalledWith({ mode: "edit", server: configured });
  await page.getByTestId("task-connection-configure-linear").click();
  expect(handlers.onConfigure.mock.calls[1]![0]).toMatchObject({
    mode: "add",
    duplicateOf: { url: "https://mcp.linear.app/mcp/readonly", headerNames: [] },
  });
  expect(container.querySelector('[data-testid="task-connection-configure-figma"]')).toEqual(null);
  await page.getByTestId("task-connection-docs-figma").click();
  expect(handlers.onOpenDocumentation).toHaveBeenCalledWith(
    "https://developers.figma.com/docs/figma-mcp-server/",
  );
  await page.getByTestId("task-connections-all").click();
  expect(handlers.onOpenTools).toHaveBeenCalledTimes(1);
});

test("Connections puts each setup link in an accessible corner button", async () => {
  const handlers = callbacks();
  const container = mount(
    <TaskConnectionsPicker
      computerName="Studio"
      state={{ kind: "ready", servers: [configured] }}
      embedded
      {...handlers}
    />,
  );
  expect(container.textContent).not.toContain("Setup guide");
  await page.getByRole("button", { name: "Setup guide: GitHub" }).click();
  expect(handlers.onOpenDocumentation).toHaveBeenCalledWith(
    "https://github.com/github/github-mcp-server",
  );
  await page.getByRole("button", { name: "Setup guide: Linear" }).click();
  expect(handlers.onOpenDocumentation).toHaveBeenCalledWith("https://linear.app/docs/mcp");
  await page.getByRole("button", { name: "Check eligibility: Figma" }).click();
  expect(handlers.onOpenDocumentation).toHaveBeenCalledWith(
    "https://developers.figma.com/docs/figma-mcp-server/",
  );
});

for (const kind of ["loading", "offline", "olderHost", "denied", "error"] as const) {
  test(`unavailable ${kind} never masquerades as an empty catalog or enables setup`, async () => {
    const handlers = callbacks();
    const state: TaskConnectionsState = { kind };
    const container = mount(
      createElement(TaskConnectionsPicker, { computerName: "Studio", state, ...handlers }),
    );
    expect(container.querySelector('[data-testid="task-connection-github"]')).toEqual(null);
    expect(container.textContent).not.toContain("Set up read-only");
    await page.getByTestId("task-connections-all").click();
    expect(handlers.onOpenTools).toHaveBeenCalledTimes(1);
    expect(handlers.onConfigure).not.toHaveBeenCalled();
  });
}

test("reviewed design references survive save failure and are inserted explicitly through existing attachments", async () => {
  const saved = new Map<string, string>();
  let fail = true;
  const repository = createDesignContextRepository({
    getItem: async (key) => saved.get(key) ?? null,
    setItem: async (key, value) => {
      if (fail) throw new Error("DISK_FAILED");
      saved.set(key, value);
    },
  });
  const onUse = vi.fn();
  const container = mount(
    createElement(DesignContextPanel, {
      serverId: "host",
      projectId: "project",
      projectName: "Timer",
      repository,
      onUse,
    }),
  );
  await page.getByTestId("design-context-add-file").click();
  await page.getByTestId("design-context-name").fill("Approved logo");
  await page.getByTestId("design-context-value").fill("design/logo.png");
  await page.getByTestId("design-context-save").click();
  expect(container.textContent).toContain("Review and approve");
  await page.getByTestId("design-context-approve").click();
  await page.getByTestId("design-context-save").click();
  await expect.poll(() => container.textContent).toContain("References could not be saved");
  expect(
    container.querySelector<HTMLInputElement>('[data-testid="design-context-value"]')!.value,
  ).toEqual("design/logo.png");
  expect(onUse).not.toHaveBeenCalled();
  await page.getByTestId("connections-design-surface").screenshot({
    path: ".vitest-screenshots/design-reference-save-error.png",
  });
  fail = false;
  await page.getByTestId("design-context-save").click();
  await page.getByRole("checkbox", { name: "Select Approved logo", exact: true }).click();
  await page.getByTestId("design-context-use").click();
  expect(onUse.mock.calls[0]![0]).toMatchObject({
    text: expect.stringContaining("Approved logo"),
    files: [{ kind: "workspace_file", path: "design/logo.png", selection: { kind: "whole_file" } }],
  });
  expect(saved.has(designContextScope("host", "project"))).toEqual(true);
  await page.getByTestId("connections-design-surface").screenshot({
    path: ".vitest-screenshots/design-reference-saved.png",
  });
});

test("design load failure gives retry and preserves the saved metadata", async () => {
  let fail = true;
  const onUse = vi.fn();
  const repository: DesignContextRepository = {
    load: async () => {
      if (fail) throw new Error("DISK_FAILED");
      return [];
    },
    save: async () => undefined,
  };
  const container = mount(
    createElement(DesignContextPanel, {
      serverId: "host",
      projectId: "project",
      projectName: "Timer",
      repository,
      onUse,
    }),
  );
  await expect.poll(() => container.textContent).toContain("Saved references could not be read");
  expect(container.querySelector('[data-testid="design-context-add-file"]')).toEqual(null);
  await page.getByTestId("connections-design-surface").screenshot({
    path: ".vitest-screenshots/design-reference-load-error.png",
  });
  fail = false;
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect.poll(() => container.textContent).toContain("Keep approved design notes");
  expect(onUse).not.toHaveBeenCalled();
});

test("a parent-owned design model retains unsaved edits when modal content unmounts", async () => {
  const repository = createDesignContextRepository({
    getItem: async () => null,
    setItem: async () => undefined,
  });
  const model = openDesignContext({ scope: designContextScope("host", "project"), repository });
  model.activate();
  const onUse = vi.fn();
  const props = { serverId: "host", projectId: "project", projectName: "Timer", model, onUse };
  const container = mount(createElement(DesignContextPanel, props));
  await page.getByTestId("design-context-add-note").click();
  await page.getByTestId("design-context-name").fill("Unsaved design direction");
  await page
    .getByTestId("design-context-value")
    .fill("Retain the approved typography and calm layout.");
  const owner = mounts[mounts.length - 1]!;
  act(() => owner.root.render(null));
  act(() => owner.root.render(createElement(DesignContextPanel, props)));
  expect(
    container.querySelector<HTMLInputElement>('[data-testid="design-context-name"]')!.value,
  ).toEqual("Unsaved design direction");
  expect(
    container.querySelector<HTMLTextAreaElement>('[data-testid="design-context-value"]')!.value,
  ).toEqual("Retain the approved typography and calm layout.");
  expect(model.getState().draft?.approved).toEqual(false);
  expect(onUse).not.toHaveBeenCalled();
  model.close();
});

test("empty references lead with creation and explain selection only after a reference is saved", async () => {
  const onUse = vi.fn();
  const container = mount(
    createElement(DesignContextPanel, {
      serverId: "host",
      projectId: "project",
      projectName: "Timer",
      repository: { load: async () => [], save: async () => undefined },
      onUse,
    }),
  );
  await expect.element(page.getByTestId("design-context-empty")).toBeVisible();
  expect(container.querySelector('[data-testid="design-context-use"]')).toBeNull();
  await page.getByTestId("design-context-add-note").click();
  expect(container.querySelector('[data-testid="design-context-empty"]')).toBeNull();
  await page.getByTestId("design-context-name").fill("Approved spacing");
  await page.getByTestId("design-context-value").fill("Use project spacing tokens.");
  await page.getByTestId("design-context-approve").click();
  await page.getByTestId("design-context-save").click();
  await expect.element(page.getByTestId("design-context-use")).toBeDisabled();
  expect(container.textContent).toContain(i18n.t("designContext.selectionHint"));
  expect(container.textContent).not.toContain("Add 0 references");
  await page.getByRole("checkbox", { name: "Select Approved spacing", exact: true }).click();
  await expect.element(page.getByTestId("design-context-use")).toBeEnabled();
  expect(container.textContent).not.toContain(i18n.t("designContext.selectionHint"));
  expect(onUse).not.toHaveBeenCalled();
  await page.getByTestId("design-context-use").click();
  expect(onUse).toHaveBeenCalledOnce();
});

test("reference row actions retain editing, approval reset and confirmed removal", async () => {
  const model = openDesignContext({
    scope: designContextScope("host", "project"),
    repository: {
      load: async () => [
        {
          id: "palette",
          title: "Approved palette",
          kind: "note",
          value: "Use project tokens",
          approved: true,
        },
      ],
      save: async () => undefined,
    },
  });
  model.activate();
  mount(
    <DesignContextPanel
      serverId="host"
      projectId="project"
      projectName="Timer"
      model={model}
      onUse={vi.fn()}
    />,
  );
  await expect.element(page.getByTestId("design-context-select-palette")).toBeVisible();
  await page.getByTestId("design-context-select-palette").click();
  await expect.element(page.getByTestId("design-context-select-palette")).toBeChecked();
  await page.getByTestId("design-context-actions-palette").click();
  await page.getByTestId("design-context-edit-palette").click();
  await expect.element(page.getByTestId("design-context-name")).toHaveValue("Approved palette");
  await page.getByTestId("design-context-value").fill("Changed direction");
  expect(model.getState().draft?.approved).toBe(false);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(model.getState().selected).toEqual(["palette"]);
  await page.getByTestId("design-context-actions-palette").click();
  await page.getByTestId("design-context-remove-palette").click();
  await expect.poll(() => fixture.confirm.mock.calls.length).toBe(1);
  expect(fixture.confirm).toHaveBeenCalledWith(expect.objectContaining({ destructive: true }));
  expect(model.getState().references).toHaveLength(1);
  fixture.confirm.mockResolvedValue(true);
  await page.getByTestId("design-context-actions-palette").click();
  await page.getByTestId("design-context-remove-palette").click();
  await expect.element(page.getByTestId("design-context-empty")).toBeVisible();
  expect(model.getState().selected).toEqual([]);
  model.close();
});

test("adding design references shows the parent's pending state and prevents another submission", async () => {
  const model = openDesignContext({
    scope: designContextScope("host", "project"),
    repository: {
      load: async () => [
        {
          id: "palette",
          title: "Approved palette",
          kind: "note",
          value: "Use project tokens",
          approved: true,
        },
      ],
      save: async () => undefined,
    },
  });
  model.activate();
  await expect.poll(() => model.getState().status).toEqual("ready");
  model.toggle("palette");
  const onUse = vi.fn();
  const props = {
    serverId: "host",
    projectId: "project",
    projectName: "Timer",
    model,
    onUse,
    applying: true,
  };
  const container = mount(createElement(DesignContextPanel, props));
  await expect.element(page.getByTestId("design-context-use")).toBeDisabled();
  expect(container.textContent).toContain(i18n.t("designContext.applying"));
  expect(onUse).not.toHaveBeenCalled();
  model.close();
});

for (const theme of ["light", "dark"] as const)
  for (const width of [320, 390, 1280]) {
    test(`connections and design references ${theme} ${width} at enlarged text`, async () => {
      fixture.theme = theme;
      fixture.width = width;
      fixture.fontScale = 1.5;
      await page.viewport(width, 844);
      const handlers = callbacks();
      const onUse = vi.fn();
      const repository: DesignContextRepository = {
        load: async () => [
          {
            id: "palette",
            title: "Approved readable palette for narrow device layouts",
            kind: "note",
            value:
              "Use the existing project typography and spacing tokens. Keep primary actions readable and preserve drafts.",
            approved: true,
          },
        ],
        save: async () => undefined,
      };
      const container = mount(
        createElement(
          React.Fragment,
          null,
          createElement(TaskConnectionsPicker, {
            computerName: "My development computer with a descriptive name",
            state: { kind: "ready", servers: [configured] },
            ...handlers,
          }),
          createElement(DesignContextPanel, {
            serverId: "host",
            projectId: "project",
            projectName: "My timer project with a descriptive name",
            repository,
            onUse,
          }),
        ),
      );
      await expect.poll(() => container.textContent).toContain("Approved readable palette");
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      const right = container.getBoundingClientRect().right;
      for (const control of container.querySelectorAll<HTMLElement>('[role="button"]')) {
        expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(right + 1);
        expect(control.scrollWidth).toBeLessThanOrEqual(control.clientWidth + 1);
        expect(control.getBoundingClientRect().height).toBeGreaterThanOrEqual(
          width < 700 ? 44 : 28,
        );
      }
      expect(onUse).not.toHaveBeenCalled();
      expect(handlers.onConfigure).not.toHaveBeenCalled();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      await page.viewport(width, Math.ceil(container.getBoundingClientRect().height) + 320);
      window.scrollTo({ top: 0 });
      await page.getByTestId("connections-design-surface").screenshot({
        path: `.vitest-screenshots/connections-design-${theme}-${width}-large-text.png`,
      });
    });
  }

const EMBEDDED_CATALOG_STATE = { kind: "ready" as const, servers: [configured] };

test("embedded catalog filters metadata without an All tools self-link", async () => {
  const handlers = callbacks();
  const { onOpenTools: _unused, ...actions } = handlers;
  const container = mount(
    <TaskConnectionsPicker
      computerName="Studio"
      state={EMBEDDED_CATALOG_STATE}
      embedded
      query="github repositories"
      {...actions}
    />,
  );
  expect(container.querySelector('[data-testid="task-connection-github"]')).not.toBeNull();
  expect(container.querySelector('[data-testid="task-connection-linear"]')).toBeNull();
  expect(container.querySelector('[data-testid="task-connections-all"]')).toBeNull();
  await page.getByTestId("task-connection-configure-github").click();
  expect(handlers.onConfigure).toHaveBeenCalledWith({ mode: "edit", server: configured });
});
