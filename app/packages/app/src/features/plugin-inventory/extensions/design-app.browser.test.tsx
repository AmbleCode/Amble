import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { AmbleDesignPanel } from "../../../../../../extensions/amble-design/client/panel";
import type { AmbleBridge } from "../../../../../../extensions/amble-design/client/codesign/bundle";
import { darkTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

// The built interface stands in here: what is under test is what Amble gives it.
const fixture = vi.hoisted(() => ({
  bridge: null as unknown,
  built: true,
  agents: [] as { id: string }[],
  draft: "",
  focused: 0,
  copied: [] as string[],
}));

vi.mock("../../../../../../extensions/amble-design/client/codesign/bundle", () => ({
  loadBundle: (bridge: unknown) => {
    fixture.bridge = bridge;
    return fixture.built ? { styles: "", CodesignApp: () => <p>Your designs</p> } : null;
  },
}));
vi.mock("@amble/plugin/client", () => ({
  useRpc: () => async () => ({ revision: 1, artifacts: [], canUndo: false, canRedo: false }),
  useWorkspace: (_id: string, select: (item: unknown) => unknown) =>
    select({ projectId: "project-1", name: "Launch", archivingAt: null }),
  useAgents: () => fixture.agents,
  useWorkspaceLayout: () => null,
  useComposers: ({ agentId }: { agentId: string }) =>
    fixture.agents.some((agent) => agent.id === agentId)
      ? [
          {
            prompt: fixture.draft,
            setPrompt: (text: string) => {
              fixture.draft = text;
            },
            focus: async () => {
              fixture.focused += 1;
            },
          },
        ]
      : [],
}));
vi.mock("@amble/plugin/client/react-native", () => ({
  Icon: () => null,
  copyText: async (text: string) => {
    fixture.copied.push(text);
  },
}));

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  Object.assign(fixture, { bridge: null, built: true, agents: [], draft: "", focused: 0 });
  fixture.copied = [];
});

async function mount() {
  container = document.createElement("div");
  container.style.cssText = "width:1100px;height:800px;display:flex";
  document.body.appendChild(container);
  root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root!.render(
      <QueryClientProvider client={client}>
        <AmbleDesignPanel
          context="workspace"
          workspaceId="ws-1"
          host={{ id: "host", label: "Computer" }}
          openScreen={() => undefined}
          theme={toPluginTheme(darkTheme)}
          layout={{ compact: false, platform: "web" }}
        />
      </QueryClientProvider>,
    );
  });
}

const bridge = () => fixture.bridge as AmbleBridge;

test("a request goes after the draft in the workspace chat box and is not sent", async () => {
  fixture.agents = [{ id: "agent-1" }];
  fixture.draft = "Also fix the footer";
  await mount();

  await expect(bridge().sendRequest("design-1", "Make the hero warmer")).resolves.toBe("sent");

  expect(fixture.draft.startsWith("Also fix the footer\n\nMake the hero warmer\n")).toBe(true);
  expect(fixture.draft).toContain("artifactId design-1");
  expect(fixture.draft).toContain("workspaceId ws-1");
  expect(fixture.focused).toBe(1);
  expect(fixture.copied).toEqual([]);
});

test("a workspace with no agent gets the request on the clipboard", async () => {
  await mount();

  await expect(bridge().sendRequest(null, "A launch page")).resolves.toBe("copied");

  expect(fixture.copied[0]).toContain("A launch page");
});

test("the design tools open over the interface and return to it", async () => {
  await mount();
  await expect.element(page.getByText("Your designs")).toBeVisible();

  await act(async () => bridge().openTools(null, true));
  await expect.element(page.getByText("Create", { exact: true })).toBeVisible();

  // Cancelling the dialog leaves nothing to work on, so the tools close.
  await act(async () => page.getByRole("button", { name: "Close" }).first().click());
  await expect.element(page.getByText("Your designs")).toBeVisible();
});

test("a copy packaged without the interface says so", async () => {
  fixture.built = false;
  await mount();

  await expect.element(page.getByText(/packaged without its interface/u)).toBeVisible();
});
