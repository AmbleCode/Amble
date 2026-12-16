import React, { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ProjectContextSheet, type ProjectContextSheetProps } from "./sheet";
import type { Agent } from "@/stores/session-store";
import type { AgentEngineeringResult } from "@getpaseo/protocol/agent-engineering";
import { i18n } from "@/i18n/i18next";

const fixture = vi.hoisted(() => ({
  theme: "light",
  width: 1280,
  fontScale: 1,
  ready: false,
  engineering: false,
  references: [] as { id: string; title: string; kind: "note"; value: string; approved: true }[],
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
vi.mock("lucide-react-native", async () => {
  try {
    const stub = await vi.importActual<Record<string, unknown>>("lucide-react-native");
    const web = (await import("lucide-react")) as unknown as Record<string, unknown>;
    return Object.fromEntries(Object.keys(stub).map((name) => [name, web[name] ?? stub[name]]));
  } catch (error) {
    console.error("[mock-factory lucide-react-native]", (error as Error)?.stack ?? error);
    throw error;
  }
});
// Real sheet presentation and controls in a browser-hosted Electron viewport.
// Host/storage adapters supply fixture data; they grant no real computer access.
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  getIsElectron: () => true,
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ entries: [] }),
}));
vi.mock("@/stores/session-store", () => {
  const snapshot = () => ({
    sessions: {
      host: {
        serverInfo: {
          features: { agentEngineering: fixture.engineering },
          permissions: fixture.ready ? ["daemon.manage"] : [],
        },
        agents: new Map<string, never>(),
        agentDetails: new Map<string, never>(),
      },
    },
  });
  return {
    selectAgentTimelineState: () => undefined,
    getSessionAgentBase: () => null,
    useSessionStore: Object.assign((select: (state: unknown) => unknown) => select(snapshot()), {
      getState: snapshot,
    }),
  };
});
// Connected public entries retain their real components; no host runtime is mounted here.
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => false,
  useHostRuntimeConnectionStatus: () => "offline",
  useHosts: () => [],
  getHostRuntimeStore: () => ({ getSnapshot: () => null }),
}));
vi.mock("@/features/mcp/mcp-servers", () => ({
  useMcpRegistry: () => ({
    isConnected: fixture.ready,
    supported: true,
    servers: [],
    save: vi.fn(),
  }),
  McpServerSheet: () => null,
}));
vi.mock("@/features/knowledge-and-memory/design-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/knowledge-and-memory/design-context")>()),
  designContextRepository: { load: async () => fixture.references, save: async () => undefined },
}));
vi.mock("expo-router", () => ({
  usePathname: () => "/",
  useLocalSearchParams: () => ({}),
  router: { push: vi.fn() },
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("react-native-unistyles", async () => {
  try {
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
  } catch (error) {
    console.error("[mock-factory react-native-unistyles]", (error as Error)?.stack ?? error);
    throw error;
  }
});

const mounts: { container: HTMLDivElement; root: Root }[] = [];
function mount(node: React.ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  mounts.push({ container, root });
  return (next: React.ReactNode) => act(() => root.render(next));
}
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
  fixture.ready = false;
  fixture.engineering = false;
  fixture.references = [];
});

const CAPTURES = "../../../../../../../output/project-context-help-20261024/captures";

type EngineeringOperation = NonNullable<
  NonNullable<ProjectContextSheetProps["client"]>["agentEngineering"]
>;
const windowsAgent = {
  id: "windows-chat",
  workspaceId: "workspace",
  cwd: "C:\\project",
  provider: "codex",
} as Agent;
const windowsScope = { projectId: "project", workspaceId: "workspace", agentId: windowsAgent.id };
function windowsContextProps(
  operation: EngineeringOperation,
  onUse: ProjectContextSheetProps["onUse"],
): ProjectContextSheetProps {
  return {
    serverId: "host",
    projectId: "project",
    projectName: "Windows project",
    computerName: "Main PC",
    cwd: "C:/project",
    scopeKey: "host:project:workspace",
    workspaceId: "workspace",
    agent: windowsAgent,
    conversationItems: [
      {
        kind: "user_message",
        id: "display-client-id",
        clientMessageId: "client-id",
        messageId: "canonical-correction",
        text: "Windows committed correction",
        timestamp: new Date("2026-10-24T00:00:00.000Z"),
      },
    ],
    client: {
      agentEngineering: operation,
      listDirectory: vi.fn(async () => ({ entries: [] })),
    } as unknown as ProjectContextSheetProps["client"],
    visible: true,
    onClose: vi.fn(),
    onUse,
  };
}

test("Windows sheet retains selected conversation and drafts while engineering requests use native cwd", async () => {
  fixture.ready = true;
  fixture.engineering = true;
  await page.viewport(1280, 1000);
  const plan: Extract<AgentEngineeringResult, { action: "context.prepare" }>["plan"] = {
    id: "windows-context-plan",
    scope: windowsScope,
    objective: "Fix Windows context",
    mode: "suggested",
    selected: [
      {
        id: "computer:windows",
        kind: "skill",
        title: "Windows conventions",
        revision: "source-r1",
        scope: "computer",
        reason: "Matches the task",
        bytes: 100,
      },
    ],
    available: [],
    excluded: [],
    maxBytes: 24576,
    estimatedBytes: 100,
    createdAt: "2026-10-24T00:00:00.000Z",
  };
  const operation = vi.fn<EngineeringOperation>(async ({ input }) => {
    if (input.action === "project.evidence")
      return {
        action: "project.evidence",
        evidence: [
          {
            id: "canonical-correction",
            projectId: "project",
            conversationId: windowsAgent.id,
            provider: "codex",
            messageId: "canonical-correction",
            revision: "host-r1",
            sourceRevision: null,
            resultRevision: null,
            kind: "user-correction",
          },
        ],
      };
    if (input.action === "context.prepare") return { action: "context.prepare", plan };
    if (input.action === "context.use")
      return {
        action: "context.use",
        planId: plan.id,
        text: "Current Windows guidance",
        selected: plan.selected,
        estimatedBytes: 100,
      };
    throw new Error("Unexpected engineering operation");
  });
  let draft = "Existing unsent request";
  const onUse = vi.fn<ProjectContextSheetProps["onUse"]>(async (selection) => {
    draft += `\n${selection.text}`;
  });
  const props = windowsContextProps(operation, onUse);
  const render = mount(createElement(ProjectContextSheet, props));
  await page.getByTestId("design-context-add-note").click();
  await page.getByTestId("design-context-name").fill("Retained reference draft");
  await page.getByTestId("project-context-memory").click();
  await expect
    .element(page.getByRole("button", { name: "Show lesson evidence", exact: true }))
    .toBeEnabled();
  await page.getByRole("button", { name: "Show lesson evidence", exact: true }).click();
  await expect
    .element(
      page.getByRole("button", {
        name: /Select evidence User message · Windows committed correction/,
      }),
    )
    .toBeVisible();
  expect(operation).toHaveBeenCalledExactlyOnceWith({
    ...windowsScope,
    cwd: "C:\\project",
    input: {
      action: "project.evidence",
      conversationId: windowsAgent.id,
      messageIds: ["canonical-correction"],
    },
  });
  expect(draft).toBe("Existing unsent request");
  await page.getByTestId("project-context-references").click();
  render(createElement(ProjectContextSheet, { ...props, agent: { ...windowsAgent } }));
  await expect
    .element(page.getByTestId("design-context-name"))
    .toHaveValue("Retained reference draft");
  await page.getByTestId("project-context-task").click();
  await page
    .getByRole("textbox", { name: "Task context objective", exact: true })
    .fill("Fix Windows context");
  await page.getByRole("button", { name: "Suggest context", exact: true }).click();
  await expect.element(page.getByText("Windows conventions", { exact: true })).toBeVisible();
  expect(operation).toHaveBeenLastCalledWith({
    ...windowsScope,
    cwd: "C:\\project",
    input: {
      action: "context.prepare",
      request: {
        objective: "Fix Windows context",
        selectedIds: [],
        excludedIds: [],
        mode: "suggested",
        maxBytes: 24576,
      },
    },
  });
  expect(draft).toBe("Existing unsent request");
  await page.getByRole("button", { name: "Add plan to request", exact: true }).click();
  await vi.waitFor(() => expect(onUse).toHaveBeenCalledOnce());
  expect(operation).toHaveBeenLastCalledWith({
    ...windowsScope,
    cwd: "C:\\project",
    input: { action: "context.use", planId: plan.id },
  });
  expect(draft).toBe("Existing unsent request\nCurrent Windows guidance");
  expect(operation).toHaveBeenCalledTimes(3);
});

test.each([
  { name: "another directory", agentCwd: "C:\\other", cwd: "C:/project", workspaceId: "workspace" },
  {
    name: "another workspace",
    agentCwd: "C:\\project",
    cwd: "C:/project",
    workspaceId: "other-workspace",
  },
  { name: "empty paths", agentCwd: "", cwd: "", workspaceId: "workspace" },
])(
  "sheet excludes $name from engineering and lesson evidence",
  async ({ agentCwd, cwd, workspaceId }) => {
    fixture.ready = true;
    fixture.engineering = true;
    const operation = vi.fn<EngineeringOperation>();
    const onUse = vi.fn<ProjectContextSheetProps["onUse"]>(async () => {});
    const props = windowsContextProps(operation, onUse);
    mount(
      createElement(ProjectContextSheet, {
        ...props,
        cwd,
        workspaceId,
        agent: { ...windowsAgent, cwd: agentCwd },
      }),
    );
    await page.getByTestId("project-context-memory").click();
    await expect
      .element(page.getByRole("button", { name: "Show lesson evidence", exact: true }))
      .toBeDisabled();
    await page.getByTestId("project-context-task").click();
    await expect
      .element(
        page.getByText("Select a conversation in this workspace to prepare its task context.", {
          exact: true,
        }),
      )
      .toBeVisible();
    await page.getByTestId("project-context-inspect").click();
    await expect
      .element(page.getByTestId("context-inspector"))
      .toHaveTextContent("Provider: Unknown");
    expect(operation).not.toHaveBeenCalled();
    expect(onUse).not.toHaveBeenCalled();
  },
);

for (const theme of ["light", "dark"] as const) {
  test(`project context ${theme} explains every tab on hover without selecting or scanning`, async () => {
    fixture.theme = theme;
    await page.viewport(1280, 900);
    document.body.style.background = theme === "dark" ? "#09090b" : "#fff";
    // A pointer user opens the sheet. Without this, the keyboard steps of the previous case leave
    // keyboard modality set, and the sheet's initial focus rightly shows the Close tooltip.
    window.dispatchEvent(new PointerEvent("pointerdown"));
    const listDirectory = vi.fn();
    const onUse = vi.fn();
    mount(
      createElement(ProjectContextSheet, {
        serverId: "host",
        projectId: "project",
        projectName: "AmbleCode",
        computerName: "Main PC",
        cwd: "/project",
        scopeKey: "host:project:workspace",
        client: { listDirectory } as unknown as React.ComponentProps<
          typeof ProjectContextSheet
        >["client"],
        visible: true,
        onClose: vi.fn(),
        onUse,
      }),
    );
    for (const section of [
      "references",
      "connections",
      "compatibility",
      "memory",
      "knowledge",
      "semantic",
      "inspect",
      "automation",
    ] as const) {
      await page.getByTestId(`project-context-${section}`).hover();
      await expect
        .element(page.getByRole("tooltip"))
        .toHaveTextContent(i18n.t(`projectContext.tabHelp.${section}`));
      await expect
        .element(page.getByTestId("project-context-references"))
        .toHaveAttribute("aria-selected", "true");
    }
    await page.screenshot({ path: `${CAPTURES}/project-context-${theme}-1280-tooltip.png` });
    expect(listDirectory).not.toHaveBeenCalled();
    expect(onUse).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Close", exact: true }).last().hover();
    await expect.element(page.getByRole("tooltip")).not.toBeInTheDocument();

    await page.getByTestId("project-context-references").click();
    await userEvent.keyboard("{Tab}");
    await expect.element(page.getByTestId("project-context-connections")).toHaveFocus();
    await expect
      .element(page.getByRole("tooltip"))
      .toHaveTextContent(i18n.t("projectContext.tabHelp.connections"));
    await expect
      .element(page.getByTestId("project-context-references"))
      .toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByTestId("task-connections")).toBeVisible();
    await expect.element(page.getByRole("tooltip")).not.toBeInTheDocument();
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`project context ${theme} populated tabs retain all existing owners`, async () => {
    fixture.theme = theme;
    fixture.ready = true;
    fixture.references = [
      {
        id: "direction",
        title: "Keep the interface calm",
        kind: "note",
        value: "Use clear hierarchy, readable text and one next action.",
        approved: true,
      },
    ];
    await page.viewport(1280, 900);
    document.body.style.background = theme === "dark" ? "#09090b" : "#fff";
    const listDirectory = vi.fn(async (_cwd: string, relativePath: string) => ({
      path: relativePath,
      entries:
        relativePath === "."
          ? [
              {
                name: "AGENTS.md",
                path: "AGENTS.md",
                kind: "file" as const,
                size: 100,
                modifiedAt: "2026-10-07",
              },
            ]
          : [],
    }));
    mount(
      createElement(ProjectContextSheet, {
        serverId: "host",
        projectId: "project",
        projectName: "AmbleCode",
        computerName: "Main PC",
        cwd: "/project",
        scopeKey: "host:project:workspace",
        client: { listDirectory } as unknown as React.ComponentProps<
          typeof ProjectContextSheet
        >["client"],
        visible: true,
        onClose: vi.fn(),
        onUse: vi.fn(async () => undefined),
        onOpenFile: vi.fn(),
      }),
    );
    await page.getByTestId("design-context-select-direction").click();
    await expect.element(page.getByTestId("design-context-select-direction")).toBeChecked();
    await page
      .getByTestId("project-context-sheet")
      .screenshot({ path: `${CAPTURES}/project-context-${theme}-1280-saved.png` });
    await page.getByTestId("project-context-connections").click();
    await expect.element(page.getByTestId("task-connection-configure-github")).toBeVisible();
    await expect.element(page.getByTestId("task-connection-configure-linear")).toBeVisible();
    await expect.element(page.getByTestId("task-connection-docs-figma")).toBeVisible();
    await expect.element(page.getByTestId("task-connections-all")).toBeVisible();
    await page
      .getByTestId("project-context-sheet")
      .screenshot({ path: `${CAPTURES}/project-context-${theme}-1280-connections.png` });
    await page.getByTestId("project-context-compatibility").click();
    expect(listDirectory).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Check project compatibility", exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: "Open AGENTS.md", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByText("Runtime loading not reported", { exact: true }))
      .toBeVisible();
    await page
      .getByTestId("project-context-sheet")
      .screenshot({ path: `${CAPTURES}/project-context-${theme}-1280-compatibility.png` });
    await page.getByTestId("project-context-references").click();
    await expect.element(page.getByTestId("design-context-select-direction")).toBeChecked();
  });
}

for (const theme of ["light", "dark"] as const)
  for (const width of [320, 390, 1280]) {
    test(`project context sheet ${theme} ${width} retains draft across tabs and keeps controls visible`, async () => {
      fixture.theme = theme;
      fixture.width = width;
      fixture.fontScale = width === 320 ? 1.5 : 1;
      await page.viewport(width, 900);
      document.body.style.background = theme === "dark" ? "#09090b" : "#fff";
      const onUse = vi.fn(async () => undefined);
      const onClose = vi.fn();
      mount(
        createElement(ProjectContextSheet, {
          serverId: "host",
          projectId: "project",
          projectName: width === 320 ? "Project with a long descriptive name" : "AmbleCode",
          computerName: width === 320 ? "Computer with a long descriptive name" : "Main PC",
          cwd: "/project",
          scopeKey: "host:project:workspace",
          client: null,
          visible: true,
          onClose,
          onUse,
        }),
      );
      await expect.element(page.getByTestId("design-context-empty")).toBeVisible();
      if (width < 700) {
        await expect
          .element(page.getByTestId("project-context-section-help"))
          .toHaveTextContent(i18n.t("projectContext.tabHelp.references"));
      }
      const sheet = page.getByTestId("project-context-sheet");
      const dialog = sheet.element().querySelector<HTMLElement>('[role="dialog"]')!;
      const bounds = dialog.getBoundingClientRect();
      expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
      const visibleControls = [...dialog.querySelectorAll<HTMLElement>('[role="button"]')].filter(
        (control) => control.getBoundingClientRect().height > 0,
      );
      for (const button of dialog.querySelectorAll<HTMLElement>(
        '[data-testid^="design-context-add-"]',
      ))
        expect(button.getBoundingClientRect().right, button.dataset.testid).toBeLessThanOrEqual(
          button.parentElement!.getBoundingClientRect().right + 1,
        );
      for (const control of visibleControls) {
        const rect = control.getBoundingClientRect();
        const name = control.outerHTML.slice(0, 400);
        expect(rect.left, name).toBeGreaterThanOrEqual(bounds.left);
        expect(rect.right, name).toBeLessThanOrEqual(bounds.right + 1);
        expect(control.scrollWidth, name).toBeLessThanOrEqual(control.clientWidth + 1);
      }
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      await sheet.screenshot({
        path: `${CAPTURES}/project-context-${theme}-${width}-empty.png`,
      });
      await page.getByTestId("design-context-add-note").click();
      await page.getByTestId("design-context-name").fill("Keep this draft");
      await page.getByTestId("project-context-connections").click();
      await expect.element(page.getByTestId("task-connections")).toBeVisible();
      if (width < 700) {
        await expect
          .element(page.getByTestId("project-context-section-help"))
          .toHaveTextContent(i18n.t("projectContext.tabHelp.connections"));
        await expect.element(page.getByRole("tooltip")).not.toBeInTheDocument();
      }
      await page.getByTestId("project-context-compatibility").click();
      await expect
        .element(page.getByText("Connect to this computer to check project files."))
        .toBeVisible();
      await page.getByTestId("project-context-references").click();
      await expect.element(page.getByTestId("design-context-name")).toHaveValue("Keep this draft");
      expect(onUse).not.toHaveBeenCalled();
      if (width === 1280) {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        await sheet.screenshot({
          path: `${CAPTURES}/project-context-${theme}-${width}-editor.png`,
        });
      }
      await page.getByRole("button", { name: "Close", exact: true }).last().click();
      expect(onClose).toHaveBeenCalledOnce();
    });
  }
