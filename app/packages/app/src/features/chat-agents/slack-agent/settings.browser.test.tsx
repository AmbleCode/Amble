import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  ConnectedSlackSettings,
  SlackAgentSection,
  SlackAgentSettingsForm,
} from "./settings-section";
import { openSlackSetupForm, type SlackSetupDependencies } from "./setup-model";
import { SettingsSubpages, useSettingsSubpageState } from "@/components/settings/subpage";
import { openExternalUrl } from "@/utils/open-external-url";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
const fixture = vi.hoisted(() => ({
  mode: "dark" as "dark" | "light",
  textScale: 1,
  supported: false,
  client: null as object | null,
  endpoint: null as string | null,
}));
// Closes the sheet, toolbar and menu import loop, which importOriginal never finishes loading.
vi.mock("@/components/ui/menu/menu-surface", () => ({
  MenuSurface: () => null,
  useMenuSurface: () => null,
  isSubPageOpen: () => false,
}));
vi.mock("@/components/ui/menu/menu-item", () => ({
  MenuCheckboxItem: () => null,
  MenuHint: () => null,
  MenuItem: () => null,
  MenuLabel: () => null,
  MenuPage: () => null,
  MenuSeparator: () => null,
  MenuTextField: () => null,
  menuRowContentInset: () => 0,
}));
vi.mock("./setup-client", async (original) => ({
  ...(await original<typeof import("./setup-client")>()),
  slackSetupEndpoint: () => fixture.endpoint,
}));
vi.mock("react-native-svg", async (importOriginal) => {
  const { createElement } = await import("react");
  // Render the component's shipped path data in Chromium. Expo's native/web
  // library selection is checked separately by the actual desktop export.
  return {
    ...(await importOriginal<typeof import("react-native-svg")>()),
    default: ({ accessible, ...props }: React.SVGProps<SVGSVGElement> & { accessible?: boolean }) =>
      createElement("svg", { ...props, "aria-hidden": accessible === false }),
    Path: (props: React.SVGProps<SVGPathElement>) => createElement("path", props),
  };
});
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => fixture.supported }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn() }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => window.innerWidth < 600,
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, size]) => [key, size * fixture.textScale]),
      ) as Theme["fontSize"],
    };
  };
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Styles | ((theme: Theme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});
vi.mock("@/components/adaptive-modal-sheet", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/adaptive-modal-sheet")>()),
  AdaptiveTextInput: (await import("@/components/adaptive-text-input")).AdaptiveTextInput,
  InlineHeaderView: ({ children }: { children: React.ReactNode }) => children,
  SheetHeaderView: ({ children }: { children: React.ReactNode }) => children,
  AdaptiveModalSheet: ({ children }: { children: React.ReactNode }) => children,
  AdaptiveScrollView: ({ children }: { children: React.ReactNode }) => children,
  FULL_SHEET_SNAP_POINTS: ["92%"],
}));
let root: Root, container: HTMLDivElement;
const preview = {
  connectionId: "connection-1",
  installationId: "installation-1",
  teamId: "T123456789",
  userId: "U123456789",
  accountId: "00000000-0000-4000-8000-000000000001",
  chatEnabled: false,
  channels: [],
  enabled: true,
  availableChannels: [{ channelId: "C123", name: "engineering-and-product-discussions" }],
};
function createModel() {
  const deps: SlackSetupDependencies = {
    endpoint: "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack",
    inspect: vi.fn().mockResolvedValue(preview),
    consume: vi.fn().mockResolvedValue({ ...preview, connectionToken: "a".repeat(48) }),
    configure: vi.fn().mockImplementation(async (config) => {
      const { connectionToken: _, ...safe } = config;
      return safe;
    }),
    remove: vi.fn().mockResolvedValue(undefined),
    load: vi.fn().mockResolvedValue({
      connections: [],
      projects: [
        {
          id: "project-1",
          name: "A long project name for the engineering team's customer application",
        },
      ],
      providers: ["claude", "openrouter"],
    }),
  };
  return { deps, model: openSlackSetupForm(deps) };
}
beforeEach(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.mode = "dark";
  fixture.textScale = 1;
  fixture.supported = false;
  fixture.client = null;
  fixture.endpoint = null;
  vi.clearAllMocks();
  await page.viewport(1100, 1000);
  container = document.createElement("div");
  container.style.cssText = "padding:24px;max-width:760px;box-sizing:border-box;margin:auto";
  document.body.style.margin = "0";
  const { darkTheme } = await import("@/styles/theme");
  document.body.style.background = darkTheme.colors.background;
  document.body.append(container);
  root = createRegistriesRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
async function render(model: ReturnType<typeof openSlackSetupForm>, online = true) {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.background = (
    fixture.mode === "dark" ? darkTheme : lightTheme
  ).colors.background;
  await mount(<SlackAgentSettingsForm model={model} online={online} />);
}
function Pages({ children }: { children: React.ReactNode }) {
  const navigation = useSettingsSubpageState();
  return (
    <SettingsSubpages navigation={navigation} parentLabel="Connections">
      {children}
    </SettingsSubpages>
  );
}
async function mount(section: React.ReactNode) {
  await act(async () => root.render(<Pages>{section}</Pages>));
}
async function openWorkspace() {
  await userEvent.click(page.getByRole("button", { name: "T123456789 · U123456789, Saved" }));
}
describe("Slack settings", () => {
  it("keeps setup hidden when the authorized host does not advertise Slack", async () => {
    fixture.client = {};
    fixture.endpoint = "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack";
    await act(async () => root.render(<SlackAgentSection serverId="host-1" />));
    expect(container.textContent).toBe("");
  });
  it("retains the saved connection's disconnect action", async () => {
    const { model, deps } = createModel();
    vi.mocked(deps.load).mockResolvedValue({
      connections: [{ ...preview, endpoint: deps.endpoint, provider: "claude" }],
      projects: [],
      providers: ["claude"],
    });
    await model.refresh();
    await render(model);
    await expect.element(page.getByText("Beta", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Slack setup code" }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Review connection" }))
      .not.toBeInTheDocument();
    await openWorkspace();
    await userEvent.click(page.getByRole("button", { name: "Disconnect" }));
    expect(deps.remove).toHaveBeenCalledWith("connection-1");
    await expect.element(page.getByRole("button", { name: "Disconnect" })).not.toBeInTheDocument();
  });
  it.each([
    { mode: "dark", width: 1100 },
    { mode: "light", width: 1100 },
    { mode: "dark", width: 390 },
    { mode: "light", width: 390 },
  ] as const)(
    "reveals setup only after Add to Slack in $mode at $width px",
    async ({ mode, width }) => {
      fixture.mode = mode;
      fixture.textScale = width < 600 ? 1.35 : 1;
      await page.viewport(width, 1000);
      fixture.supported = true;
      fixture.client = {
        listSlackAgentConnections: async () => ({ connections: [] }),
        listProjects: async () => ({ projects: [] }),
        listAvailableProviders: async () => ({ providers: [] }),
      };
      fixture.endpoint = "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack";
      const { darkTheme, lightTheme } = await import("@/styles/theme");
      document.body.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.background;
      await mount(<SlackAgentSection serverId="host-1" />);
      await expect
        .element(page.getByRole("textbox", { name: "Slack setup code" }))
        .not.toBeInTheDocument();
      await expect
        .element(page.getByRole("button", { name: "Review connection" }))
        .not.toBeInTheDocument();
      await expect.element(page.getByText("Beta", { exact: true })).toBeVisible();
      const logo = container.querySelector("svg");
      expect(logo?.getBoundingClientRect().width).toBe(24);
      expect(logo?.querySelectorAll("path").length).toBe(4);
      await page.screenshot({
        path: `../../../../../../../output/integration-confidence-20261022/ui/slack-${mode}-${width}-before.png`,
        fullPage: true,
      });
      await userEvent.click(page.getByRole("button", { name: "Add to Slack" }));
      expect(openExternalUrl).toHaveBeenCalledWith("https://www.amblecode.com/slack");
      await expect.element(page.getByRole("textbox", { name: "Slack setup code" })).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Review connection" })).toBeVisible();
      await userEvent.fill(page.getByRole("textbox", { name: "Slack setup code" }), "a".repeat(40));
      await userEvent.click(page.getByRole("button", { name: "Add to Slack" }));
      await expect
        .element(page.getByRole("textbox", { name: "Slack setup code" }))
        .toHaveValue("a".repeat(40));
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/integration-confidence-20261022/ui/slack-${mode}-${width}-after.png`,
        fullPage: true,
      });
    },
  );
  it("keeps a missing Slack service diagnostic in the details", async () => {
    fixture.supported = true;
    fixture.client = {};
    fixture.endpoint = null;
    await page.viewport(390, 700);
    await mount(<SlackAgentSection serverId="host-1" />);
    const row = page.getByRole("button", { name: "Slack, Beta" });
    await expect.element(row).toBeVisible();
    await expect.element(page.getByText("Beta", { exact: true })).toBeVisible();
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
    expect(container.querySelector("svg")?.getBoundingClientRect().width).toBe(24);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    await page.screenshot({
      path: "../../../../../../../output/integration-confidence-20261022/ui/slack-unavailable-compact.png",
      fullPage: true,
    });
    await row.click();
    await expect.element(page.getByRole("alert")).toHaveTextContent("SLACK_SERVICE_UNAVAILABLE");
  });
  it("remains usable during StrictMode effect replay and suppresses a save after unmount", async () => {
    const { deps } = createModel();
    await act(async () =>
      root.render(
        <React.StrictMode>
          <Pages>
            <ConnectedSlackSettings deps={deps} online />
          </Pages>
        </React.StrictMode>,
      ),
    );
    await userEvent.click(page.getByRole("button", { name: "Add to Slack" }));
    await userEvent.fill(page.getByRole("textbox", { name: "Slack setup code" }), "a".repeat(40));
    await userEvent.click(page.getByRole("button", { name: "Review connection" }));
    await expect
      .element(page.getByText("Slack workspace T123456789 · person U123456789"))
      .toBeVisible();
    await userEvent.click(page.getByRole("switch", { name: "Allow general chat" }));
    // Keep consumption unresolved while the real adapter unmounts.
    let resolve!: (value: Awaited<ReturnType<SlackSetupDependencies["consume"]>>) => void;
    vi.mocked(deps.consume).mockImplementation(
      () =>
        new Promise((finish) => {
          resolve = finish;
        }),
    );
    // Channel selection is a real picker action in this case.
    await userEvent.click(page.getByRole("button", { name: /Slack channel/ }));
    await userEvent.click(page.getByText("#engineering-and-product-discussions", { exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Enable on this computer" }));
    await vi.waitFor(() => expect(deps.consume).toHaveBeenCalledOnce());
    await act(async () => root.render(null));
    await act(async () => resolve({ ...preview, connectionToken: "a".repeat(48) }));
    expect(deps.configure).not.toHaveBeenCalled();
  });
  it("reviews the exact person before the enable action consumes a code", async () => {
    const { model, deps } = createModel();
    await model.refresh();
    model.setChannel("C123", "Engineering");
    await render(model);
    await userEvent.click(page.getByRole("button", { name: "Add to Slack" }));
    expect(deps.inspect).not.toHaveBeenCalled();
    expect(deps.consume).not.toHaveBeenCalled();
    expect(deps.configure).not.toHaveBeenCalled();
    await userEvent.fill(page.getByRole("textbox", { name: "Slack setup code" }), "a".repeat(40));
    await userEvent.click(page.getByRole("button", { name: "Review connection" }));
    await expect
      .element(page.getByText("Slack workspace T123456789 · person U123456789"))
      .toBeVisible();
    expect(deps.consume).not.toHaveBeenCalled();
    await userEvent.click(page.getByRole("switch", { name: "Allow general chat" }));
    await userEvent.click(page.getByRole("button", { name: "Enable on this computer" }));
    await expect.element(page.getByText("Slack is enabled on this computer.")).toBeVisible();
    expect(deps.configure).toHaveBeenCalledOnce();
  });
  it("keeps setup and the entered code available after a failed review", async () => {
    const { model, deps } = createModel();
    vi.mocked(deps.inspect).mockRejectedValueOnce(new Error("expired"));
    await model.refresh();
    await render(model);
    await userEvent.click(page.getByRole("button", { name: "Add to Slack" }));
    await userEvent.fill(page.getByRole("textbox", { name: "Slack setup code" }), "a".repeat(40));
    await userEvent.click(page.getByRole("button", { name: "Review connection" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent("SLACK_SETUP_CODE_UNAVAILABLE");
    await expect
      .element(page.getByRole("textbox", { name: "Slack setup code" }))
      .toHaveValue("a".repeat(40));
    await userEvent.click(page.getByRole("button", { name: "Review connection" }));
    await expect
      .element(page.getByText("Slack workspace T123456789 · person U123456789"))
      .toBeVisible();
    expect(deps.consume).not.toHaveBeenCalled();
    expect(deps.configure).not.toHaveBeenCalled();
  });
  it.each(["dark", "light"] as const)(
    "keeps review controls readable on compact %s with enlarged text",
    async (mode) => {
      fixture.mode = mode;
      fixture.textScale = 1.35;
      await page.viewport(390, 1100);
      const { model } = createModel();
      await model.refresh();
      model.setCode("a".repeat(40));
      await model.review();
      model.setChannel("C123", "#engineering-and-product-discussions");
      model.setProject(
        "project-1",
        "A long project name for the engineering team's customer application",
      );
      await render(model);
      await userEvent.click(page.getByRole("button", { name: "Add to Slack" }));
      await expect
        .element(page.getByRole("button", { name: "Enable on this computer" }))
        .toBeVisible();
      await expect.element(page.getByText("Beta", { exact: true }).last()).toBeVisible();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
      await page.screenshot({
        path: `../../../../../../../output/integration-confidence-20261022/ui/slack-${mode}-compact-review.png`,
        fullPage: true,
      });
    },
  );
  it("explains a disconnected computer and prevents submission", async () => {
    const { model, deps } = createModel();
    await model.refresh();
    model.setCode("a".repeat(40));
    await model.review();
    await render(model, false);
    await userEvent.click(page.getByRole("button", { name: "Add to Slack" }));
    await expect
      .element(page.getByRole("button", { name: "Enable on this computer" }))
      .toBeDisabled();
    await expect
      .element(
        page.getByText("This computer is disconnected. Reconnect to change Slack access.").last(),
      )
      .toBeVisible();
    expect(deps.consume).not.toHaveBeenCalled();
  });
  describe("code prompt tokens", () => {
    const BOT = "xoxb-1111-2222-secretbot";
    const APP = "xapp-1-A1-2222-secretapp";
    async function savedConnection() {
      const { model, deps } = createModel();
      vi.mocked(deps.load).mockResolvedValue({
        connections: [{ ...preview, endpoint: deps.endpoint, provider: "claude" }],
        projects: [],
        providers: ["claude"],
      });
      await model.refresh();
      const promptApp = {
        supported: true,
        deps: {
          set: vi.fn(async (connectionId: string, app: unknown) => ({
            connectionId,
            configured: app !== null,
            connected: app !== null,
          })),
          status: vi.fn(async () => [
            { connectionId: "connection-1", configured: false, connected: false },
          ]),
        },
      };
      return { model, promptApp };
    }
    async function renderWith(
      model: ReturnType<typeof openSlackSetupForm>,
      promptApp: Parameters<typeof SlackAgentSettingsForm>[0]["promptApp"],
    ) {
      await mount(<SlackAgentSettingsForm model={model} online promptApp={promptApp} />);
      await openWorkspace();
    }
    it.each([
      { mode: "dark", width: 1100 },
      { mode: "light", width: 390 },
    ] as const)(
      "saves write-only tokens, empties the fields and shows status in $mode at $width px",
      async ({ mode, width }) => {
        fixture.mode = mode;
        fixture.textScale = width < 600 ? 1.35 : 1;
        await page.viewport(width, 1200);
        const { model, promptApp } = await savedConnection();
        await renderWith(model, promptApp);
        await expect.element(page.getByText("Not set up", { exact: true })).toBeVisible();
        const bot = page.getByLabelText("Slack bot token");
        const app = page.getByLabelText("Slack app-level token");
        await expect.element(bot).toHaveAttribute("type", "password");
        await expect.element(app).toHaveAttribute("type", "password");
        await expect.element(page.getByRole("button", { name: "Save tokens" })).toBeDisabled();
        await userEvent.fill(bot, BOT);
        await userEvent.fill(app, APP);
        await userEvent.click(page.getByRole("button", { name: "Save tokens" }));
        expect(promptApp.deps.set).toHaveBeenCalledWith("connection-1", {
          botToken: BOT,
          appToken: APP,
        });
        await expect.element(page.getByText("Connected", { exact: true })).toBeVisible();
        await expect.element(page.getByLabelText("Slack bot token")).toHaveValue("");
        await expect.element(page.getByLabelText("Slack app-level token")).toHaveValue("");
        // The field labels name the bare prefixes. Neither saved token, nor anything
        // shaped like one, may appear in the page.
        expect(document.body.innerHTML).not.toContain(BOT);
        expect(document.body.innerHTML).not.toContain(APP);
        expect(document.body.textContent).not.toMatch(/(xoxb|xapp)-[A-Za-z0-9]/);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
        await userEvent.click(page.getByRole("button", { name: "Remove tokens" }));
        expect(promptApp.deps.set).toHaveBeenLastCalledWith("connection-1", null);
        await expect.element(page.getByText("Not set up", { exact: true })).toBeVisible();
      },
    );
    it("rejects a wrong prefix without echoing it", async () => {
      const { model, promptApp } = await savedConnection();
      await renderWith(model, promptApp);
      await userEvent.fill(page.getByLabelText("Slack bot token"), "xoxp-wrong-token-here");
      await userEvent.fill(page.getByLabelText("Slack app-level token"), APP);
      await userEvent.click(page.getByRole("button", { name: "Save tokens" }));
      await expect.element(page.getByRole("alert")).toHaveTextContent("SLACK_PROMPT_APP_INVALID");
      expect(document.body.textContent).not.toContain("xoxp-wrong");
      expect(promptApp.deps.set).not.toHaveBeenCalled();
    });
    it("tells the owner to update an older host", async () => {
      const { model, promptApp } = await savedConnection();
      await renderWith(model, { ...promptApp, supported: false });
      await expect.element(page.getByRole("alert")).toHaveTextContent("SLACK_HOST_UPDATE_REQUIRED");
      await expect
        .element(page.getByRole("button", { name: "Save tokens" }))
        .not.toBeInTheDocument();
    });
  });
});
