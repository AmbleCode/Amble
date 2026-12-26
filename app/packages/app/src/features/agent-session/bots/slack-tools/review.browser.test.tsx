import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, onTestFinished, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BotsSlackToolsReview, type BotsSlackToolsPorts } from "./index";
import { emptyDotsData, type Dot } from "../model";
import type { BotSlackToolsRequest, BotSlackToolsResult } from "@getpaseo/protocol/bot-slack-tools";
import { RetainedPanelActivity } from "@/components/retained-panel";
const fixture = vi.hoisted(() => ({ mode: "light", allowed: true }));
// The package entry that browsers resolve lacks the modal sheet; the module build has it.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("../access", () => ({ useDotsAccess: () => (fixture.allowed ? "allowed" : "viewer") }));
vi.mock("../host-capabilities", () => ({
  requestBotsSlackTools: () => {
    throw new Error("Injected ports required");
  },
  supportsBotsSlackTools: () => false,
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({ theme: theme(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (
        styles:
          | Record<string, unknown>
          | ((value: ReturnType<typeof theme>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(theme())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (value: ReturnType<typeof theme>, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (value: ReturnType<typeof theme>, rt?: object) => object;
      }) {
        return (
          <Component
            {...props}
            {...mapping?.(theme(), { breakpoint: "md" })}
            {...uniProps?.(theme(), { breakpoint: "md" })}
          />
        );
      },
  };
});

const dot: Dot = {
  id: "dot",
  name: "Researcher",
  instructions: "Precise answers",
  spaceId: "local",
  authorizedSpaceIds: ["local"],
  policy: { research: true, memory: true, learning: true, connectedApps: true },
};
const data = {
  ...emptyDotsData(),
  policy: dot.policy,
  spaces: [
    {
      id: "local",
      name: "Approved Space",
      description: "",
      hostBinding: { serverId: "host", spaceId: "host-space" },
    },
  ],
};
const initial: BotSlackToolsResult = {
  binding: null,
  grant: null,
  available: true,
  errorCode: null,
  models: [
    { id: "claude-sonnet-4-6", label: "Sonnet" },
    { id: "claude-opus-4-6", label: "Opus" },
  ],
};
async function mount(width = 320) {
  fixture.allowed = true;
  fixture.mode = width === 320 ? "dark" : "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const request = vi.fn(async (_host: string, input: BotSlackToolsRequest) =>
    input.action === "inspect"
      ? initial
      : {
          ...initial,
          grant: input.grant,
          binding: {
            connectionId: input.connectionId,
            channelId: input.channelId,
            specialist: input.specialist,
            enabled: true,
            revision: 1,
            updatedAt: 1,
          },
        },
  );
  const review = vi.fn(async (_message: string) => true),
    saved = vi.fn();
  const ports: BotsSlackToolsPorts = Object.freeze({ supports: () => true, request, review });
  const container = document.createElement("div");
  const background = width === 320 ? "#111111" : "#ffffff";
  const savedBackground = document.body.style.background;
  document.body.style.background = background;
  container.style.background = background;
  container.style.width = `${width}px`;
  container.style.padding = "12px";
  container.style.boxSizing = "border-box";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const render = async (active = true, nextData = data) => {
    await act(async () =>
      root.render(
        <BottomSheetModalProvider>
          <RetainedPanelActivity active={active}>
            <BotsSlackToolsReview
              serverId="host"
              connectionId="connection"
              channelId="CHAN"
              data={nextData}
              dot={dot}
              ports={ports}
              onSaved={saved}
            />
          </RetainedPanelActivity>
        </BottomSheetModalProvider>,
      ),
    );
  };
  onTestFinished(async () => {
    await act(async () => root.unmount());
    container.remove();
    document.body.style.background = savedBackground;
  });
  await render();
  return { request, review, saved, render, container };
}

test.each([320, 1440])(
  "reviewed channel model/Spaces/tools save at %ipx without starting a thread",
  async (width) => {
    const f = await mount(width);
    expect(f.request).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Inspect channel grant", exact: true }).click();
    await page.getByRole("switch", { name: "Authorized Bots tools", exact: true }).click();
    await page.getByRole("button", { name: "Claude model (Sonnet)", exact: true }).click();
    await page.getByText("Opus", { exact: true }).click();
    await page.getByRole("switch", { name: "Approved Space", exact: true }).click();
    await page.getByRole("switch", { name: "Research", exact: true }).click();
    await page.getByRole("switch", { name: "Create and edit pages", exact: true }).click();
    await page.getByRole("button", { name: "Review and save channel grant", exact: true }).click();
    await vi.waitFor(() => expect(f.saved).toHaveBeenCalledOnce());
    expect(f.request.mock.calls[1]![1]).toMatchObject({
      action: "bind",
      expectedRevision: 0,
      grant: {
        model: "claude-opus-4-6",
        spaceIds: ["host-space"],
        defaultSpaceId: "host-space",
        pageMode: "write",
        policy: { research: true },
      },
    });
    expect(f.review.mock.calls[0]![0]).toContain("new private Slack threads only");
    expect(f.container.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../../../../../output/bot-parity-team-20261019/runtime/slack-review-${width}.png`,
    });
  },
);

test("hidden or changed local Space scope cancels a held confirmation without discarding its draft", async () => {
  const f = await mount();
  await page.getByRole("button", { name: "Inspect channel grant", exact: true }).click();
  await page.getByRole("switch", { name: "Authorized Bots tools", exact: true }).click();
  await page.getByRole("switch", { name: "Approved Space", exact: true }).click();
  let finish!: (value: boolean) => void;
  f.review.mockImplementationOnce(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
  );
  await page.getByRole("button", { name: "Review and save channel grant", exact: true }).click();
  await vi.waitFor(() => expect(f.review).toHaveBeenCalledOnce());
  await f.render(false);
  await act(async () => finish(true));
  expect(f.request).toHaveBeenCalledTimes(1);
  await f.render(true);
  await expect
    .element(page.getByRole("switch", { name: "Approved Space", exact: true }))
    .toHaveAttribute("aria-checked", "true");
  f.review.mockImplementationOnce(async () => {
    await f.render(true, { ...data, spaces: [] });
    return true;
  });
  await page.getByRole("button", { name: "Review and save channel grant", exact: true }).click();
  expect(f.request).toHaveBeenCalledTimes(1);
});
