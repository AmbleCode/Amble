import React from "react";
import { flushSync } from "react-dom";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterAll, afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { WorkspaceScriptPayloadSchema } from "@getpaseo/protocol/messages";
import { DropdownMenu, DropdownMenuContent } from "@/components/ui/dropdown-menu";
import Globe from "lucide-react-native/icons/globe";
import Play from "lucide-react-native/icons/play";
import {
  workspaceCommandIcon,
  WorkspaceCommandOption,
  WorkspaceCommandTrigger,
  useWorkspaceCommandSelection,
} from "./index";

const scripts = [
  { scriptName: "preview", type: "service" },
  { scriptName: "backend", type: "service" },
  { scriptName: "test", type: "script" },
].map((script) =>
  WorkspaceScriptPayloadSchema.parse({
    ...script,
    hostname: "localhost",
    port: 8081,
    lifecycle: "stopped",
    health: null,
  }),
);
const container = document.createElement("div");
container.style.cssText = "padding:100px 20px; background:#fafafa";
document.body.append(container);
const root = createRegistriesRoot(container);

interface FixtureProps {
  serverId?: string;
  workspaceId?: string;
  commands?: typeof scripts;
  disabled?: boolean;
  pending?: boolean;
  hideLabels?: boolean;
  onRun(name: string): void;
}

function Fixture({
  serverId = "host-a",
  workspaceId = "workspace-a",
  commands = scripts,
  disabled = false,
  pending = false,
  hideLabels = false,
  onRun,
}: FixtureProps) {
  const { selected, select } = useWorkspaceCommandSelection({
    serverId,
    workspaceId,
    scripts: commands,
  });
  return (
    <>
      <ReducedMotionConfig mode={ReduceMotion.Always} />
      <DropdownMenu>
        <WorkspaceCommandTrigger
          selected={selected}
          disabled={disabled}
          pending={pending}
          onRun={onRun}
          hideLabels={hideLabels}
        />
        <DropdownMenuContent testID="command-menu" align="start" minWidth={280}>
          {commands.map((script) => (
            <WorkspaceCommandOption
              key={script.scriptName}
              name={script.scriptName}
              selected={selected?.scriptName === script.scriptName}
              onSelect={select}
            />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function recordRuns() {
  const names: string[] = [];
  return {
    names,
    onRun(name: string) {
      names.push(name);
    },
  };
}
function render(props: FixtureProps) {
  flushSync(() => root.render(<Fixture {...props} />));
}
afterEach(() => flushSync(() => root.render(null)));
afterAll(() => {
  root.unmount();
  container.remove();
});

test("main button opens the default app without opening the menu", async () => {
  await page.viewport(1100, 700);
  const runs = recordRuns();
  render(runs);
  await page.getByRole("button", { name: "Open app: preview", exact: true }).click();
  expect(runs.names).toEqual(["preview"]);
  await expect.element(page.getByTestId("command-menu")).not.toBeInTheDocument();
});

test("the run action and command drawer share one pill without a divider", async () => {
  const runs = recordRuns();
  render(runs);
  const arrow = page.getByTestId("workspace-scripts-button").element();
  expect(getComputedStyle(arrow).borderLeftWidth).toBe("0px");
});

test("arrow lists all commands; selection only changes the main action", async () => {
  const runs = recordRuns();
  render(runs);
  await page.getByRole("button", { name: "Choose app command" }).click();
  await expect
    .element(page.getByTestId("workspace-command-choice-preview"))
    .toHaveAttribute("aria-checked", "true");
  await expect.element(page.getByTestId("workspace-command-choice-backend")).toBeVisible();
  await page.getByTestId("workspace-command-choice-test").click();
  expect(runs.names).toEqual([]);
  await expect.element(page.getByTestId("command-menu")).not.toBeInTheDocument();
  await page.getByRole("button", { name: "Run command: test", exact: true }).click();
  expect(runs.names).toEqual(["test"]);
  await page.getByRole("button", { name: "Choose app command" }).click();
  await expect
    .element(page.getByTestId("workspace-command-choice-test"))
    .toHaveAttribute("aria-checked", "true");
  await userEvent.keyboard("{Escape}");
  expect(runs.names).toEqual(["test"]);
});

test("narrow headers retain command selection and an accessible launch action", async () => {
  const runs = recordRuns();
  render(runs);
  await page.getByRole("button", { name: "Choose app command" }).click();
  await page.getByTestId("workspace-command-choice-test").click();
  const button = page.getByRole("button", { name: "Run command: test", exact: true });
  const wideWidth = button.element().getBoundingClientRect().width;
  render({ ...runs, hideLabels: true });
  expect(button.element().getBoundingClientRect().width).toBeLessThan(wideWidth);
  expect(runs.names).toEqual([]);
  await button.click();
  expect(runs.names).toEqual(["test"]);
});

test("the app launch button shows no visible 'Open app' words but keeps its accessible name", async () => {
  await page.viewport(1100, 700);
  const runs = recordRuns();
  render({
    ...runs,
    commands: scripts.map((s) => ({
      ...s,
      scriptName: s.scriptName === "preview" ? "mobile-test" : s.scriptName,
    })),
  });
  const button = page.getByRole("button", { name: "Open app: mobile-test", exact: true });
  await expect.element(button).toBeVisible();
  await expect.element(button).toHaveTextContent("mobile-test");
  expect(button.element().textContent).not.toContain("Open app");
  await page.screenshot({
    path: "../../../../../../../../output/v019-release/open-app-label/after-desktop.png",
  });
  await page.viewport(390, 700);
  await page.screenshot({
    path: "../../../../../../../../output/v019-release/open-app-label/after-390.png",
  });
});

test.each([{ serverId: "host-b" }, { workspaceId: "workspace-b" }])(
  "selection is isolated after changing scope: %j",
  async (scope) => {
    const runs = recordRuns();
    render(runs);
    await page.getByRole("button", { name: "Choose app command" }).click();
    await page.getByTestId("workspace-command-choice-test").click();
    render({ ...runs, ...scope });
    await page.getByRole("button", { name: "Open app: preview", exact: true }).click();
    expect(runs.names).toEqual(["preview"]);
  },
);

test("a removed selected command requires a new selection rather than running another command", async () => {
  const runs = recordRuns();
  render(runs);
  await page.getByRole("button", { name: "Choose app command" }).click();
  await page.getByTestId("workspace-command-choice-test").click();
  render({ ...runs, commands: scripts.slice(0, 2) });
  await expect.element(page.getByTestId("workspace-run-command")).toBeDisabled();
  await page.getByRole("button", { name: "Choose app command" }).click();
  await page.getByTestId("workspace-command-choice-backend").click();
  await page.getByRole("button", { name: "Open app: backend", exact: true }).click();
  expect(runs.names).toEqual(["backend"]);
});

test.each([{ disabled: true }, { pending: true }])(
  "unavailable or busy launch prevents a duplicate action: %j",
  async (state) => {
    const runs = recordRuns();
    render({ ...runs, ...state });
    await expect.element(page.getByTestId("workspace-run-command")).toBeDisabled();
    page
      .getByTestId("workspace-run-command")
      .element()
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(runs.names).toEqual([]);
    await page.getByRole("button", { name: "Choose app command" }).click();
    await expect.element(page.getByTestId("workspace-command-choice-preview")).toBeVisible();
  },
);

test("the selector carries the type icon and list rows have no second icon", async () => {
  expect(workspaceCommandIcon("service")).toBe(Globe);
  expect(workspaceCommandIcon(undefined)).toBe(Globe);
  expect(workspaceCommandIcon("script")).toBe(Play);
  const runs = recordRuns();
  render(runs);
  const trigger = page.getByTestId("workspace-run-command").element();
  const triggerIcon = trigger.querySelector("svg");
  if (triggerIcon) expect(triggerIcon.getAttribute("class")).toContain("lucide-globe");
  expect(trigger.textContent).not.toContain("Open app");
  await page.getByRole("button", { name: "Choose app command" }).click();
  for (const name of ["preview", "test"]) {
    expect(
      page.getByTestId(`workspace-command-choice-${name}`).element().querySelector("svg"),
    ).toBeNull();
  }
  await userEvent.keyboard("{Escape}");
});

for (const [target, name] of [
  ["preview", "mobile-test"],
  ["test", "unit-tests"],
] as const) {
  for (const [label, width] of [
    ["desktop", 1100],
    ["390", 390],
  ] as const) {
    test(`header screenshot: ${target} target at ${label}`, async () => {
      await page.viewport(width, 500);
      const runs = recordRuns();
      render({
        ...runs,
        commands: scripts.map((s) =>
          Object.assign({}, s, { scriptName: s.scriptName === target ? name : s.scriptName }),
        ),
      });
      if (target !== "preview") {
        await page.getByRole("button", { name: "Choose app command" }).click();
        await page.getByTestId(`workspace-command-choice-${name}`).click();
      }
      await page.screenshot({
        path: `../../../../../../../output/v019-release/open-app-label/icons-${target === "preview" ? "app" : "script"}-${label}.png`,
        element: container,
      });
    });
  }
}

test("the command arrow shows its tooltip on hover and on keyboard focus", async () => {
  // Tooltips are for pointers: at the phone width the tests above leave behind, there are none.
  await page.viewport(1100, 700);
  render(recordRuns());
  const arrow = page.getByRole("button", { name: "Choose app command" });
  await arrow.hover();
  await expect.element(page.getByTestId("workspace-scripts-button-tooltip")).toBeVisible();
  const run = page.getByRole("button", { name: "Open app: preview", exact: true });
  await run.hover();
  // Hovering leaves focus alone: the arrow is the next tab stop after the run button.
  (run.element() as HTMLElement).focus();
  await userEvent.keyboard("{Tab}");
  await expect.element(arrow).toHaveFocus();
  await expect.element(page.getByTestId("workspace-scripts-button-tooltip")).toBeVisible();
});
