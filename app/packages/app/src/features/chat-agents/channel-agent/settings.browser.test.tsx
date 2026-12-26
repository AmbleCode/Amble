import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ChannelAgentSection, ChannelAgentSettingsForm } from "./settings-section";
import { openChannelSetupForm, type ChannelSetupDependencies } from "./setup-model";
import { SettingsSubpages, useSettingsSubpageState } from "@/components/settings/subpage";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
const fixture = vi.hoisted(() => ({
  mode: "dark" as "dark" | "light",
  textScale: 1,
  supported: false,
  client: null as object | null,
}));
vi.mock("react-native-svg", async (importOriginal) => {
  const { createElement } = await import("react");
  // Render the component's shipped path data in Chromium. Expo's native/web
  // library selection is checked separately by the actual desktop export.
  return {
    ...(await importOriginal<object>()),
    default: ({ accessible, ...props }: React.SVGProps<SVGSVGElement> & { accessible?: boolean }) =>
      createElement("svg", { ...props, "aria-hidden": accessible === false }),
    Path: (props: React.SVGProps<SVGPathElement>) => createElement("path", props),
    Circle: (props: React.SVGProps<SVGCircleElement>) => createElement("circle", props),
  };
});
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => fixture.supported }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn() }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useIsCompactFormFactor: () => window.innerWidth < 600,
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
// A factory that awaits `importOriginal` deadlocks: the real module reaches itself again through
// pane-content-toolbar, dropdown-menu and menu-surface (added later),
// and the mocked import waits for the factory. So every export the graph needs is listed here.
vi.mock("@/components/adaptive-modal-sheet", async () => ({
  FULL_SHEET_SNAP_POINTS: ["92%"],
  SheetHandle: () => null,
  SheetBackground: () => null,
  SheetDragArea: () => null,
  AdaptiveTextInput: (await import("@/components/adaptive-text-input")).AdaptiveTextInput,
  InlineHeaderView: ({ children }: { children: React.ReactNode }) => children,
  SheetHeaderView: ({ children }: { children: React.ReactNode }) => children,
  AdaptiveModalSheet: ({ children }: { children: React.ReactNode }) => children,
  AdaptiveScrollView: ({ children }: { children: React.ReactNode }) => children,
}));

let root: Root, container: HTMLDivElement;
beforeEach(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.mode = "dark";
  fixture.textScale = 1;
  fixture.supported = false;
  fixture.client = null;
  document.body.style.margin = "0";
  container = document.createElement("div");
  container.style.cssText = "padding:16px;max-width:760px;box-sizing:border-box;margin:auto";
  document.body.append(container);
  root = createRegistriesRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
function modelFixture() {
  const deps: ChannelSetupDependencies = {
    newId: () => "bot-1",
    load: vi.fn(async () => ({
      connections: [],
      projects: [
        { id: "project-1", name: "Customer application with a representative long project name" },
      ],
      providers: ["claude", "codex", "opencode"],
    })),
    configure: vi.fn(async (config) => {
      const { credentials: _, ...publicConfig } = config;
      return { ...publicConfig, state: "online" };
    }),
    remove: vi.fn(async () => undefined),
  };
  return { deps, model: openChannelSetupForm(deps, true) };
}
async function render(model: ReturnType<typeof openChannelSetupForm>) {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.background = (
    fixture.mode === "dark" ? darkTheme : lightTheme
  ).colors.background;
  await act(async () =>
    root.render(
      <Pages>
        <ChannelAgentSettingsForm model={model} />
      </Pages>,
    ),
  );
}
function Pages({ children }: { children: React.ReactNode }) {
  const navigation = useSettingsSubpageState();
  return (
    <SettingsSubpages navigation={navigation} parentLabel="Connections">
      {children}
    </SettingsSubpages>
  );
}
async function openSetup() {
  await page.getByRole("button", { name: "Add connection" }).click();
}
async function openTelegram() {
  await page.getByRole("button", { name: "Telegram, Online" }).click();
}
it("hides new setup on an older or unauthorized host", async () => {
  fixture.client = {
    supportsChannelAgentAccessPolicy: () => false,
    supportsChannelAgentTelegramTopics: () => false,
    supportsChannelBotTarget: () => false,
  };
  const queryClient = new QueryClient();
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <ChannelAgentSection serverId="host-1" />
      </QueryClientProvider>,
    ),
  );
  expect(container.textContent).toBe("");
});
it.each([
  ["dark", 320],
  ["light", 320],
  ["dark", 1100],
  ["light", 1100],
] as const)(
  "keeps credentials, review and draft recovery usable in %s at %spx",
  async (mode, width) => {
    fixture.mode = mode;
    fixture.textScale = width === 320 ? 1.35 : 1;
    await page.viewport(width, 2000);
    const { deps, model } = modelFixture();
    await model.refresh();
    await render(model);
    await expect.element(page.getByText("Beta", { exact: true })).toBeVisible();
    const beta = [...container.querySelectorAll<HTMLElement>("*")].find(
      (element) => element.childElementCount === 0 && element.textContent === "Beta",
    )!;
    expect(beta.getBoundingClientRect().right).toBeLessThanOrEqual(width);
    await page.getByRole("button", { name: "Add connection" }).click();
    const token = page.getByLabelText("Bot token");
    await token.fill("123:synthetic-private-token");
    await page.getByLabelText("Allowed user IDs").fill("12345");
    await page.getByLabelText("Allowed channel IDs").fill("-56789");
    const input = container.querySelector<HTMLInputElement>('input[aria-label="Bot token"]')!;
    expect(input.type).toBe("password");
    expect(deps.configure).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.getByRole("button", { name: "Add connection" }).click();
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Bot token"]')!.value).toBe(
      "123:synthetic-private-token",
    );
    await page.getByRole("button", { name: "Review connection" }).click();
    await expect
      .element(page.getByText("Review access on this computer", { exact: true }))
      .toBeVisible();
    expect(deps.configure).not.toHaveBeenCalled();
    const overflow = [
      ...container.querySelectorAll<HTMLElement>('button,input,[role="button"]'),
    ].filter((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.width && (bounds.left < -1 || bounds.right > width + 1);
    });
    expect(overflow).toEqual([]);
    await page.screenshot({
      path:
        "../../../../../../../output/integration-confidence-20261022/ui/channel-" +
        mode +
        "-" +
        width +
        ".png",
      fullPage: true,
    });
    await page.getByRole("button", { name: "Enable on this computer" }).click();
    expect(deps.configure).toHaveBeenCalledOnce();
    await openTelegram();
    await expect.element(page.getByRole("button", { name: "Disconnect Telegram" })).toBeVisible();
    await page.getByRole("button", { name: "Replace Telegram credentials" }).click();
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Bot token"]')!.value).toBe(
      "",
    );
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.getByRole("button", { name: "Disconnect Telegram" }).click();
    expect(deps.remove).toHaveBeenCalledWith("bot-1");
  },
);
it("shows actionable failure while preserving edits and disabled controls offline", async () => {
  const { deps, model } = modelFixture();
  await model.refresh();
  await render(model);
  await page.getByRole("button", { name: "Add connection" }).click();
  await page.getByLabelText("Bot token").fill("123:synthetic");
  await page.getByLabelText("Allowed user IDs").fill("12345");
  await page.getByLabelText("Allowed channel IDs").fill("-56789");
  vi.mocked(deps.configure).mockRejectedValue(new Error("Bearer private /Users/secret"));
  await page.getByRole("button", { name: "Review connection" }).click();
  await page.getByRole("button", { name: "Enable on this computer" }).click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("CHANNEL_CONFIGURE_FAILED");
  expect(container.textContent).not.toContain("Bearer private");
  await act(async () => model.setOnline(false));
  await expect.element(page.getByText("Computer disconnected", { exact: true })).toBeVisible();
  expect(container.querySelector<HTMLInputElement>('input[aria-label="Bot token"]')!.value).toBe(
    "123:synthetic",
  );
});
it("exposes the exact Teams callback and keeps independent platform drafts", async () => {
  const { model } = modelFixture();
  await model.refresh();
  model.open("microsoft-teams");
  await render(model);
  await openSetup();
  await expect.element(page.getByText(/callback path \/api\/channel-agent\/bot-1/)).toBeVisible();
  await page.getByLabelText("Client secret").fill("synthetic-teams-secret");
  await act(async () => model.setPlatform("telegram"));
  await act(async () => model.setPlatform("microsoft-teams"));
  expect(
    container.querySelector<HTMLInputElement>('input[aria-label="Client secret"]')!.value,
  ).toBe("synthetic-teams-secret");
});

it.each([320, 1100] as const)(
  "offers the ADR-0196 platforms and their callback guidance at %spx",
  async (width) => {
    fixture.textScale = width === 320 ? 1.35 : 1;
    await page.viewport(width, 2000);
    const { model } = modelFixture();
    await model.refresh();
    model.open("whatsapp-cloud");
    await render(model);
    await openSetup();
    for (const label of [
      "Phone number ID",
      "Access token",
      "App secret",
      "Public HTTPS callback URL",
    ])
      await expect.element(page.getByLabelText(label)).toBeVisible();
    expect(container.querySelector<HTMLInputElement>('input[aria-label="App secret"]')!.type).toBe(
      "password",
    );
    await expect.element(page.getByText("Webhook verify token", { exact: true })).toBeVisible();
    await act(async () => model.setPlatform("matrix"));
    await expect.element(page.getByLabelText("Homeserver URL (https)")).toBeVisible();
    await act(async () => model.setPlatform("google-chat"));
    await expect.element(page.getByLabelText("Service account private key")).toBeVisible();
    const overflow = [...container.querySelectorAll<HTMLElement>("input,button")].filter((el) => {
      const b = el.getBoundingClientRect();
      return b.width && (b.left < -1 || b.right > width + 1);
    });
    expect(overflow).toEqual([]);
  },
);

const ADR_0210_FIELDS: Record<string, string[]> = {
  email: ["Mailbox address", "IMAP server (port 993 TLS, or 143 STARTTLS)"],
  sms: ["Twilio account SID", "Twilio auth token", "Public HTTPS callback URL"],
  line: ["Channel secret", "Channel access token", "Public HTTPS callback URL"],
  webex: ["Bot access token", "Webhook secret", "Public HTTPS callback URL"],
  zulip: ["Zulip URL (https)", "Bot email address", "Bot API key"],
  rocketchat: ["Rocket.Chat URL (https)", "Bot user ID", "Personal access token"],
  feishu: [
    "App ID",
    "Encrypt key",
    "Verification token",
    "Connection (webhook or websocket)",
    "Public HTTPS callback URL",
  ],
  dingtalk: ["Client ID (AppKey)", "Client secret (AppSecret)"],
  irc: ["IRC server (TLS)", "Bot nickname", "NickServ password (optional)"],
};
it.each([390, 1100] as const)(
  "offers the ADR-0210 to ADR-0218 platforms with their fields and no overflow at %spx",
  async (width) => {
    await page.viewport(width, 3000);
    const { model } = modelFixture();
    await model.refresh();
    model.open("email");
    await render(model);
    await openSetup();
    for (const [platform, labels] of Object.entries(ADR_0210_FIELDS)) {
      await act(async () => model.setPlatform(platform as never));
      for (const label of labels) await expect.element(page.getByLabelText(label)).toBeVisible();
      const overflow = [...container.querySelectorAll<HTMLElement>("input,button")].filter((el) => {
        const b = el.getBoundingClientRect();
        return b.width && (b.left < -1 || b.right > width + 1);
      });
      expect(overflow, platform).toEqual([]);
    }
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Bot API key"]')).toBeNull();
    await act(async () => model.setPlatform("zulip"));
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Bot API key"]')!.type).toBe(
      "password",
    );
  },
);

it.each([320, 1100] as const)(
  "shows access policy fields and the pairing panel without overflow at %spx",
  async (width) => {
    fixture.textScale = width === 320 ? 1.35 : 1;
    await page.viewport(width, 2400);
    const { deps } = modelFixture();
    deps.accessPolicy = true;
    deps.pairing = {
      list: vi.fn(async () => ({
        pending: [
          {
            userId: "42",
            requestedAt: "2026-11-25T10:00:00.000Z",
            expiresAt: "2026-11-25T11:00:00.000Z",
          },
        ],
      })),
      approve: vi.fn(async () => ({ outcome: "approved" as const, userId: "42" })),
      clear: vi.fn(async () => 1),
    };
    deps.load = vi.fn(async () => ({
      connections: [
        {
          connectionId: "bot-1",
          platform: "telegram" as const,
          provider: "claude",
          mode: "chat" as const,
          projectId: null,
          allowedUserIds: ["12345"],
          allowedChannelIds: [],
          dmPolicy: "pairing" as const,
          pendingPairingCount: 1,
          enabled: true,
          state: "online" as const,
        },
      ],
      projects: [],
      providers: ["claude"],
    }));
    const model = openChannelSetupForm(deps, true);
    await model.refresh();
    await render(model);
    await openTelegram();
    await page.getByRole("button", { name: "Review Telegram pairing requests" }).click();
    await expect.element(page.getByText("42 asked at", { exact: false })).toBeVisible();
    await page.getByLabelText("Pairing code").fill("abcd2345");
    await page.getByRole("button", { name: "Approve code" }).click();
    expect(deps.pairing.approve).toHaveBeenCalledWith("bot-1", "ABCD2345");
    await page.getByRole("button", { name: "Replace Telegram credentials" }).click();
    for (const label of [
      "Approver IDs",
      "Restart owner ID",
      "Home channel IDs",
      "Bot user IDs",
      "Sender rules",
    ])
      await expect.element(page.getByLabelText(label)).toBeVisible();
    await expect.element(page.getByText("Direct messages", { exact: true })).toBeVisible();
    const overflow = [
      ...container.querySelectorAll<HTMLElement>('input,button,[role="button"],[role="switch"]'),
    ].filter((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.width && (bounds.left < -1 || bounds.right > width + 1);
    });
    expect(overflow).toEqual([]);
  },
);

it.each([390, 1100] as const)(
  "manages Telegram forum topics without overflow at %spx",
  async (width) => {
    fixture.textScale = width === 390 ? 1.35 : 1;
    await page.viewport(width, 2400);
    const { deps } = modelFixture();
    deps.topics = {
      list: vi.fn(async () => [{ chatId: "-1001", name: "Plans", threadId: 7 }]),
      ensure: vi.fn(async () => ({ outcome: "created" as const, threadId: 9 })),
      rename: vi.fn(async () => ({ outcome: "renamed" as const, threadId: 7 })),
    };
    deps.load = vi.fn(async () => ({
      connections: [
        {
          connectionId: "bot-1",
          platform: "telegram" as const,
          provider: "claude",
          mode: "chat" as const,
          projectId: null,
          allowedUserIds: ["12345"],
          allowedChannelIds: ["-1001"],
          enabled: true,
          state: "online" as const,
        },
      ],
      projects: [],
      providers: ["claude"],
    }));
    const model = openChannelSetupForm(deps, true);
    await model.refresh();
    await render(model);
    await openTelegram();
    await page.getByRole("button", { name: "Manage Telegram forum topics" }).click();
    await expect.element(page.getByText("Plans · topic 7 in -1001")).toBeVisible();
    await page.getByLabelText("Topic chat ID").fill("-1001");
    await page.getByLabelText("Topic name").fill("Ops");
    await page.getByRole("button", { name: "Create topic" }).click();
    expect(deps.topics.ensure).toHaveBeenCalledWith("bot-1", "-1001", "Ops");
    await expect.element(page.getByText("Created topic 9.")).toBeVisible();
    const overflow = [
      ...container.querySelectorAll<HTMLElement>('input,button,[role="button"],[role="switch"]'),
    ].filter((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.width && (bounds.left < -1 || bounds.right > width + 1);
    });
    expect(overflow).toEqual([]);
  },
);

it("keeps the diagnostic code off the overview row and on the connection's page", async () => {
  const { deps } = modelFixture();
  deps.load = vi.fn(async () => ({
    connections: [
      {
        connectionId: "bot-1",
        platform: "microsoft-teams" as const,
        provider: "claude",
        mode: "chat" as const,
        projectId: null,
        allowedUserIds: ["12345", "67890"],
        allowedChannelIds: ["19:channel"],
        enabled: true,
        state: "setup_required" as const,
        diagnosticCode: "CHANNEL_TEAMS_AWAITING_CALLBACK",
      },
    ],
    projects: [],
    providers: ["claude"],
  }));
  const model = openChannelSetupForm(deps, true);
  await model.refresh();
  await render(model);
  const row = page.getByRole("button", { name: "Microsoft Teams, Setup required" });
  await expect.element(row).toBeVisible();
  const channelRows = page.getByTestId("chat-apps-other");
  await expect.element(channelRows.getByText(/^Waiting for the platform/)).toBeVisible();
  await expect
    .element(channelRows.getByText("General chat · 2 approved people · 1 approved channel"))
    .toBeVisible();
  const overview = container.querySelector('[data-testid="chat-apps-other"]')!;
  expect(overview.textContent).not.toContain("CHANNEL_TEAMS_AWAITING_CALLBACK");
  await row.click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("CHANNEL_TEAMS_AWAITING_CALLBACK");
  await page.getByRole("button", { name: "Connections" }).click();
  await expect.element(row).toBeVisible();
  await vi.waitFor(() =>
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Microsoft Teams, Setup required",
    ),
  );
});

it("keeps a form through Back and returns from a replacement to its connection", async () => {
  const { model } = modelFixture();
  await model.refresh();
  await render(model);
  await expect.element(page.getByText("No connections yet", { exact: true })).toBeVisible();
  await openSetup();
  await page.getByLabelText("Bot token").fill("123:synthetic");
  await page.getByLabelText("Allowed user IDs").fill("12345");
  await page.getByLabelText("Allowed channel IDs").fill("-56789");
  await page.getByRole("button", { name: "Show credentials" }).click();
  await page.getByRole("button", { name: "Connections" }).click();
  await openSetup();
  const token = () => container.querySelector<HTMLInputElement>('input[aria-label="Bot token"]')!;
  expect(token().value).toBe("123:synthetic");
  expect(token().type).toBe("password");
  await page.getByRole("button", { name: "Review connection" }).click();
  await page.getByRole("button", { name: "Enable on this computer" }).click();
  await openTelegram();
  await page.getByRole("button", { name: "Replace Telegram credentials" }).click();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Disconnect Telegram" })).toBeVisible();
});
