import React, { act, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { i18n } from "@/i18n/i18next";
import { darkTheme, lightTheme } from "@/styles/theme";
import { BotsComputerUseSetting } from "./bots-computer-use";
import { ComputerUseSettingsSection } from "./settings-section";
import { TalkControlHostSetting } from "./talk-control-settings";

const fixture = vi.hoisted(() => ({
  mode: "dark" as "dark" | "light",
  platform: "win32",
  local: true,
  enabled: false,
  request: vi.fn(),
  talk: vi.fn(),
  confirm: vi.fn(),
}));

vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
// Talk, it clicks only needs to draw here; no microphone or dictation host is involved.
vi.mock("@/hooks/use-dictation", () => {
  const dictation = { cancelDictation: async () => undefined };
  return { useDictation: () => dictation };
});
vi.mock("@/hooks/use-is-dictation-ready", () => ({ useIsDictationReady: () => false }));

vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: () => fixture.local,
  useLocalDaemonServerId: () => null,
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSessionStore: () => ({ enabled: fixture.enabled }),
}));
vi.mock("@/desktop/electron/host", () => ({
  getElectronHost: () => ({
    platform: fixture.platform,
    remoteOwner: { computerUse: fixture.request, computerUseTalk: fixture.talk },
  }),
}));
vi.mock("react-native-svg", async () => {
  // @ts-expect-error Upstream web entry has no subpath declarations.
  const web = await import("react-native-svg/lib/module/elements.web.js");
  return { ...(await import("../../../../test-stubs/react-native-svg-elements")), ...web };
});
vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  const current = () =>
    (fixture.mode === "dark" ? themes.darkTheme : themes.lightTheme) as typeof themes.darkTheme;
  type Theme = typeof themes.darkTheme;
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", getTheme: current },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (factory: Styles | ((theme: Theme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof factory === "function" ? factory(current())[key] : factory[key],
          },
        ),
    },
    withUnistyles: (Component: ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return <Component {...mapping?.(current())} {...uniProps?.(current())} {...props} />;
      },
  };
});

let root: Root;
let container: HTMLDivElement;
beforeEach(async () => {
  await i18n.changeLanguage("en");
  fixture.mode = "dark";
  fixture.platform = "win32";
  fixture.local = true;
  fixture.enabled = false;
  Surface = ComputerUseSettingsSection;
  fixture.confirm.mockReset().mockResolvedValue(true);
  fixture.request
    .mockReset()
    .mockImplementation(async (input?: object) =>
      input && ("listBots" in input || "agentId" in input)
        ? { supported: true, bots: [] }
        : { enabled: false, appAllowlist: [], supported: true, helperInstalled: true },
    );
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.body.style.margin = "0";
  container = document.createElement("div");
  container.style.cssText =
    "box-sizing:border-box;width:100%;max-width:760px;margin:auto;padding:16px";
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.style.margin = "";
  document.body.style.background = "";
  vi.unstubAllGlobals();
});
let Surface = ComputerUseSettingsSection;
async function render() {
  document.body.style.background = (
    fixture.mode === "dark" ? darkTheme : lightTheme
  ).colors.background;
  await act(async () =>
    root.render(
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <Surface serverId="host" />
      </>,
    ),
  );
}

test.each([
  ["dark", 1100],
  ["light", 320],
] as const)(
  "shows Windows examples as placeholders and preserves unsaved input in %s at %spx",
  async (mode, width) => {
    fixture.mode = mode;
    await page.viewport(width, 900);
    await render();
    const input = page.getByRole("textbox", { name: "Allowed applications" });
    await expect.element(input).toBeVisible();
    const element = container.querySelector<HTMLTextAreaElement>("textarea")!;
    expect(element.placeholder).toBe("Notepad\nGoogle Chrome");
    expect(element.value).toBe("");
    expect(getComputedStyle(element, "::placeholder").color).not.toBe(
      getComputedStyle(element).color,
    );
    expect(element.getBoundingClientRect().right).toBeLessThanOrEqual(width);
    await expect
      .element(page.getByTestId("computer-use-toggle"))
      .toHaveAttribute("aria-checked", "false");
    await page.screenshot({
      path: `../../../../.vitest-screenshots/F3-computer-use-${mode}-${width}.png`,
    });
    await input.fill("Notepad\nMy application with a long custom name");
    await render();
    expect(element.value).toBe("Notepad\nMy application with a long custom name");
    // Only the computer state: the Bot list moved to the Bots settings.
    expect(fixture.request).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-testid="computer-use-bots"]')).toBeNull();
  },
);

test.each([
  ["darwin", "TextEdit\nGoogle Chrome"],
  ["linux", "Google Chrome"],
  ["", "Google Chrome"],
])("uses examples for the local %s host", async (platform, placeholder) => {
  fixture.platform = platform;
  await render();
  expect(container.querySelector("textarea")?.placeholder).toBe(placeholder);
  expect(fixture.request).toHaveBeenCalledTimes(1);
});

test("a remote computer search target reveals read-only state without reading the local allowlist", async () => {
  fixture.local = false;
  await render();
  await expect.element(page.getByTestId("computer-use-settings")).toBeVisible();
  await expect.element(page.getByTestId("computer-use-read-only")).toBeVisible();
  expect(container.querySelector("textarea")).toBeNull();
  expect(fixture.request).not.toHaveBeenCalled();
});

async function renderBots() {
  Surface = BotsComputerUseSetting;
  await render();
}

function serveBots(enabled: boolean) {
  let saved = enabled;
  fixture.request.mockImplementation(async (input?: { botEnabled?: boolean }) => {
    if (!input) return { enabled: true, appAllowlist: [], supported: true, helperInstalled: true };
    if (input.botEnabled !== undefined) saved = input.botEnabled;
    return { supported: true, bots: [{ agentId: "bot-1", name: "Researcher", enabled: saved }] };
  });
}

test("switches a Bot on only after the owner confirms", async () => {
  serveBots(false);
  fixture.confirm.mockResolvedValueOnce(false);
  await renderBots();
  const toggle = page.getByTestId("computer-use-bot-bot-1");
  await expect.element(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  expect(fixture.request).not.toHaveBeenCalledWith({ agentId: "bot-1", botEnabled: true });
  await toggle.click();
  await expect.element(toggle).toHaveAttribute("aria-checked", "true");
  expect(fixture.request).toHaveBeenCalledWith({ agentId: "bot-1", botEnabled: true });
});

test("switches a Bot off without asking", async () => {
  serveBots(true);
  await renderBots();
  const toggle = page.getByTestId("computer-use-bot-bot-1");
  await expect.element(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect.element(toggle).toHaveAttribute("aria-checked", "false");
  expect(fixture.confirm).not.toHaveBeenCalled();
});

test("offers a retry when an older desktop refuses the Bot list", async () => {
  fixture.request.mockImplementation(async (input?: object) => {
    if (input) throw new Error("COMPUTER_USE_REQUEST_INVALID");
    return { enabled: true, appAllowlist: [], supported: true, helperInstalled: true };
  });
  await renderBots();
  await expect.element(page.getByTestId("computer-use-bots-retry")).toBeVisible();
});

test("shows no Bot switches away from Windows", async () => {
  fixture.platform = "darwin";
  await renderBots();
  await expect.poll(() => fixture.request.mock.calls.length).toBe(1);
  expect(container.querySelector('[data-testid="computer-use-bots"]')).toBeNull();
});

test("a paired device is offered no Bot switches and reads nothing", async () => {
  fixture.local = false;
  await renderBots();
  expect(container.querySelector('[data-testid="computer-use-bots"]')).toBeNull();
  expect(fixture.request).not.toHaveBeenCalled();
});

test("Talk, it clicks has its own card and follows the computer use switch", async () => {
  Surface = TalkControlHostSetting;
  await render();
  await expect.element(page.getByTestId("talk-control")).toBeVisible();
  await expect
    .element(page.getByText("Turn on computer use in Permissions to use Talk, it clicks."))
    .toBeVisible();
  const panel = page.getByTestId("talk-control").element() as HTMLElement;
  expect(getComputedStyle(panel).paddingLeft).not.toBe("0px");
  expect(fixture.talk).not.toHaveBeenCalled();
  await page.screenshot({ path: `../../../../.vitest-screenshots/talk-control-card.png` });
});
