import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ScrollView, Text, View } from "react-native";
import { SheetAwareTextInput as TextInput } from "@/components/ui/text-input/sheet-aware";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import {
  PeopleScreen,
  clearPeopleDrafts,
} from "../../../../../../extensions/amble-teams/client/people";
import type {
  PeopleBoard,
  PeopleCommand,
  PeopleResponse,
  PluginPeopleAccount,
  PluginScreenProps,
} from "@lyre/plugin/client";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

const openScreen = () => undefined;

const fixture = vi.hoisted(() => ({
  account: null as unknown as PluginPeopleAccount,
  workspaces: vi.fn(),
}));
vi.mock("@lyre/plugin/client", () => ({
  usePeopleAccount: () => fixture.account,
  usePaseo: () => ({ workspaces: { list: fixture.workspaces } }),
}));
vi.mock("@lyre/plugin/client/react-native", () => {
  const Modal = Object.assign(
    ({ open, title, children }: { open: boolean; title: string; children: React.ReactNode }) =>
      open ? (
        <View>
          <Text>{title}</Text>
          {children}
        </View>
      ) : null,
    { Content: ({ children }: { children: React.ReactNode }) => <View>{children}</View> },
  );
  return { ScrollView, TextInput, Modal, Icon: () => null };
});
const sender = "11111111-1111-4111-8111-111111111111";
const recipient = "22222222-2222-4222-8222-222222222222";
const teamId = "33333333-3333-4333-8333-333333333333";
const taskId = "44444444-4444-4444-8444-444444444444";
const compactLayout: PluginScreenProps["layout"] = { compact: true, platform: "web" };
const desktopLayout: PluginScreenProps["layout"] = { compact: false, platform: "web" };
const fixtureHost = { id: "host-a", label: "Computer" };
const taskHost = { id: "host-a", label: "Jon's computer" };
const screenParams = {};
const viewportHeight = 900;
let previousBodyMargin = "";

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  previousBodyMargin = document.body.style.margin;
  document.body.style.margin = "0";
});

afterEach(() => {
  document.body.style.margin = previousBodyMargin;
  vi.unstubAllGlobals();
});

async function mountContainer(width: number) {
  // Container width alone leaves desktop controls outside Vitest's narrow iframe.
  await page.viewport(width, viewportHeight);
  expect(window.innerWidth).toBe(width);
  const container = document.createElement("div");
  container.style.width = "100%";
  container.style.height = `${viewportHeight}px`;
  container.style.display = "flex";
  container.style.flexDirection = "column";
  document.body.append(container);
  expect(container.getBoundingClientRect().width).toBe(width);
  return container;
}

async function capturePeople(container: HTMLElement, name: string) {
  await page.screenshot({
    path: `../../../../.vitest-screenshots/amble-people-${name}.png`,
    element: container,
  });
}

async function captureFailure(
  container: HTMLElement,
  name: string,
  details: Record<string, unknown>,
) {
  // Only synthetic fixture values are recorded, before finally unmounts the UI.
  console.error(
    "People browser failure",
    JSON.stringify({
      ...details,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      container: container.getBoundingClientRect().toJSON(),
      focused: document.activeElement?.getAttribute("aria-label"),
      inputs: Array.from(
        container.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"),
      ).map((input) => ({ label: input.getAttribute("aria-label"), value: input.value })),
      controls: Array.from(container.querySelectorAll('[role="radio"], [role="button"]')).map(
        (control) => ({
          label: control.getAttribute("aria-label"),
          checked: control.getAttribute("aria-checked"),
          disabled: control.getAttribute("aria-disabled"),
          bounds: control.getBoundingClientRect().toJSON(),
        }),
      ),
      alerts: Array.from(container.querySelectorAll('[role="alert"]')).map(
        (alert) => alert.textContent,
      ),
    }),
  );
  // A secondary capture error must not replace the original failed assertion.
  await capturePeople(container, `${name}-failure`).catch((captureError) => {
    console.error("People failure screenshot could not be saved", captureError);
  });
}

test("an unavailable service preserves input and another account cannot inherit the private draft", async () => {
  clearPeopleDrafts();
  const account = (userId: string): PluginPeopleAccount => ({
    userId,
    scope: `${userId}:1`,
    phase: "ready",
    active: true,
    createId: () => teamId,
    async exchange(command) {
      if (command.kind !== "list") throw new Error("TEAMS_PEOPLE_UNAVAILABLE");
      const board: PeopleBoard = {
        id: teamId,
        name: "Navigation team",
        ownerId: sender,
        revision: 0,
        members: [
          { userId: sender, name: "Jon" },
          { userId: recipient, name: "Maya" },
        ],
        tasks: [],
      };
      return {
        userId,
        teams: [{ id: teamId, name: board.name, ownerId: sender }],
        board: command.teamId === null ? null : board,
        invite: null,
      };
    },
  });
  fixture.account = account(sender);
  fixture.workspaces.mockResolvedValue({
    entries: [{ id: "workspace-a", name: "Navigation app", projectDisplayName: "Product" }],
    pageInfo: { nextCursor: null, prevCursor: null, hasMore: false },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = await mountContainer(390);
  const root = createRoot(container);
  const render = () =>
    root.render(
      <QueryClientProvider client={client}>
        <PeopleScreen
          theme={toPluginTheme(lightTheme)}
          layout={compactLayout}
          host={fixtureHost}
          openScreen={openScreen}
          params={screenParams}
        />
      </QueryClientProvider>,
    );
  const openDraft = async () => {
    await page.getByRole("radio", { name: "Navigation team", exact: true }).click();
    await page.getByRole("button", { name: "Send a task", exact: true }).click();
  };
  try {
    await act(async () => render());
    await openDraft();
    await page.getByRole("textbox", { name: "Task title" }).fill("Private draft");
    await page.getByRole("radio", { name: "Maya", exact: true }).click();
    await page.getByRole("radio", { name: "Navigation app, Product" }).click();
    await page.getByRole("button", { name: "Send task", exact: true }).click();
    await expect
      .element(page.getByRole("alert").first())
      .toHaveTextContent("TEAMS_PEOPLE_UNAVAILABLE");
    await expect
      .element(page.getByRole("textbox", { name: "Task title" }))
      .toHaveValue("Private draft");
    await capturePeople(container, "unavailable-390");
    fixture.account = account(recipient);
    await act(async () => render());
    await openDraft();
    await expect.element(page.getByRole("textbox", { name: "Task title" })).toHaveValue("");
  } catch (error) {
    await captureFailure(container, "account-switch-390", { scope: fixture.account.scope });
    throw error;
  } finally {
    await act(async () => root.unmount());
    container.remove();
    client.clear();
    clearPeopleDrafts();
  }
});

test.each([390, 1100])(
  "People sends, returns and reviews a scoped task at width %s",
  async (width) => {
    clearPeopleDrafts();
    let board: PeopleBoard = {
      id: teamId,
      name: "Navigation team",
      ownerId: sender,
      revision: 0,
      members: [
        { userId: sender, name: "Jon" },
        { userId: recipient, name: "Maya" },
      ],
      tasks: [],
    };
    const calls: PeopleCommand[] = [];
    const account = (userId: string, generation: number): PluginPeopleAccount => ({
      userId,
      scope: `${userId}:${generation}`,
      phase: "ready",
      active: true,
      createId: () => taskId,
      async exchange(command): Promise<PeopleResponse> {
        calls.push(command);
        if (command.kind === "addTask") {
          board = {
            ...board,
            revision: board.revision + 1,
            tasks: [
              ...board.tasks,
              {
                id: command.taskId,
                title: command.title,
                description: command.description,
                criteria: command.criteria,
                workspace: command.workspace,
                senderId: userId,
                assigneeId: command.assigneeId,
                status: "open",
                result: "",
              },
            ],
          };
        } else if (command.kind === "progress" || command.kind === "review") {
          board = {
            ...board,
            revision: board.revision + 1,
            tasks: board.tasks.map((task) =>
              task.id === command.taskId
                ? {
                    ...task,
                    status: command.status,
                    result: command.kind === "progress" ? command.result : task.result,
                  }
                : task,
            ),
          };
        }
        return {
          userId,
          teams: [{ id: board.id, name: board.name, ownerId: board.ownerId }],
          board: command.kind === "list" && command.teamId === null ? null : board,
          invite: null,
        };
      },
    });
    fixture.account = account(sender, 1);
    fixture.workspaces.mockResolvedValue({
      entries: [
        {
          id: "workspace-a",
          name: "Navigation app",
          projectDisplayName: "Product",
          archivingAt: null,
        },
        {
          id: "workspace-b",
          name: "A second workspace with a long descriptive name",
          projectDisplayName: "Website",
          archivingAt: null,
        },
      ],
      pageInfo: { nextCursor: null, prevCursor: null, hasMore: false },
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const container = await mountContainer(width);
    const root = createRoot(container);
    let stage = "open-compose";
    const render = () =>
      root.render(
        <QueryClientProvider client={client}>
          <PeopleScreen
            theme={toPluginTheme(width < 500 ? lightTheme : darkTheme)}
            layout={width < 500 ? compactLayout : desktopLayout}
            host={taskHost}
            openScreen={openScreen}
            params={screenParams}
          />
        </QueryClientProvider>,
      );
    try {
      await act(async () => render());
      await page.getByRole("radio", { name: "Navigation team", exact: true }).click();
      await page.getByRole("button", { name: "Send a task", exact: true }).click();
      await page.getByRole("textbox", { name: "Task title" }).fill("Review the compact navigation");
      await page.getByRole("radio", { name: "Maya", exact: true }).click();
      await page
        .getByRole("radio", { name: "A second workspace with a long descriptive name, Website" })
        .click();
      await page.getByRole("textbox", { name: "Acceptance checks" }).fill("All controls reachable");
      // Save the visible compose state before a failed assertion can exhaust the test budget.
      await capturePeople(container, `compose-${width}`);
      stage = "verify-compose";
      await expect
        .element(page.getByRole("textbox", { name: "Task title" }))
        .toHaveValue("Review the compact navigation");
      await expect
        .element(page.getByRole("radio", { name: "Maya", exact: true }))
        .toHaveAttribute("aria-checked", "true");
      await expect
        .element(
          page.getByRole("radio", {
            name: "A second workspace with a long descriptive name, Website",
          }),
        )
        .toHaveAttribute("aria-checked", "true");
      await expect
        .element(page.getByRole("textbox", { name: "Acceptance checks" }))
        .toHaveValue("All controls reachable");
      await expect
        .element(page.getByRole("button", { name: "Send task", exact: true }))
        .toBeEnabled();
      stage = "send";
      await page.getByRole("button", { name: "Send task", exact: true }).click();
      await expect.poll(() => board.tasks.length).toBe(1);
      expect(board.tasks[0].workspace.workspaceId).toBe("workspace-b");
      expect(board.tasks[0].assigneeId).toBe(recipient);
      expect(calls.filter((command) => command.kind === "addTask")).toHaveLength(1);
      stage = "recipient-return";
      fixture.account = account(recipient, 2);
      await act(async () => render());
      await page.getByRole("radio", { name: "Navigation team", exact: true }).click();
      await page.getByRole("button", { name: "Review the compact navigation, To do" }).click();
      await page
        .getByRole("textbox", { name: "Your update or result" })
        .fill("Keyboard and compact controls checked.");
      await page.getByRole("button", { name: "Return for review" }).click();
      await expect.poll(() => board.tasks[0].status).toBe("returned");
      stage = "sender-review";
      fixture.account = account(sender, 3);
      await act(async () => render());
      await page.getByRole("radio", { name: "Navigation team", exact: true }).click();
      await page.getByRole("tab", { name: "Sent", exact: true }).click();
      await page
        .getByRole("button", { name: "Review the compact navigation, Ready to review" })
        .click();
      await expect.element(page.getByRole("button", { name: "Accept result" })).toBeVisible();
      await capturePeople(container, `review-${width}`);
      await page.getByRole("button", { name: "Accept result" }).click();
      await expect.poll(() => board.tasks[0].status).toBe("accepted");
      await expect.element(page.getByText("Accepted", { exact: true })).toBeVisible();
      await capturePeople(container, `accepted-${width}`);
    } catch (error) {
      await captureFailure(container, `workflow-${width}`, {
        stage,
        scope: fixture.account.scope,
        commands: calls,
        board,
      });
      throw error;
    } finally {
      await act(async () => root.unmount());
      container.remove();
      client.clear();
      clearPeopleDrafts();
    }
  },
);
