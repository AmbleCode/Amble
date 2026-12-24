import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaInsetsContext, SafeAreaFrameContext } from "react-native-safe-area-context";
import { ReviewBaseSelector } from "./selector";

const fixture = vi.hoisted(() => ({
  active: true,
  connected: true,
  supported: true,
  authorized: true,
  mode: "dark",
  refs: vi.fn(),
  select: vi.fn(),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string>) =>
      (values?.defaultValue ?? key).replace(
        /\{\{(\w+)\}\}/gu,
        (_all, name: string) => values?.[name] ?? "",
      ),
  }),
}));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => false,
}));
vi.mock("@/components/retained-panel", async (original) => ({
  ...(await original<typeof import("@/components/retained-panel")>()),
  useRetainedPanelActive: () => fixture.active,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => ({ workspaceGitToolsRefsDetails: fixture.refs }),
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (value: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          serverInfo: {
            features: { gitTools: fixture.supported, gitToolsRefsDetails: fixture.supported },
            permissions: fixture.authorized ? ["workspace.read", "workspace.write"] : [],
          },
          workspaces: new Map([
            [
              "work",
              { projectId: "project", workspaceDirectory: "/repo", projectRootPath: "/repo" },
            ],
          ]),
          projects: new Map([["project", {}]]),
        },
      },
    }),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: { breakpoint: "md" } }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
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
      mapping?: (theme: ReturnType<typeof current>, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});
vi.mock("@/components/ui/text-input", async (original) => ({
  ...(await original<typeof import("@/components/ui/text-input")>()),
  EditingTextInput: (await import("@/components/ui/text-input/text-input.web")).EditingTextInput,
}));

const local = "refs/heads/main";
const remote = "refs/remotes/upstream/main";
const observation = (refs: string[], nextCursor?: string) => ({
  workspaceId: "work",
  refsToken: "same-observation",
  nextCursor,
  rows: refs.map((ref) => ({
    ref,
    kind: ref.startsWith("refs/heads/") ? "local" : "remote",
    commitOid: "a".repeat(40),
    symbolicTarget: null,
  })),
});
let root: Root;
let container: HTMLDivElement;
let client: QueryClient;
const SAFE_INSETS = { top: 0, left: 0, right: 0, bottom: 0 };
const SAFE_FRAME = { x: 0, y: 0, width: 1100, height: 750 };
function render() {
  root.render(
    <QueryClientProvider client={client}>
      <SafeAreaInsetsContext.Provider value={SAFE_INSETS}>
        <SafeAreaFrameContext.Provider value={SAFE_FRAME}>
          <ReviewBaseSelector
            serverId="host"
            workspaceId="work"
            selected={remote}
            defaultBaseRef="main"
            supported={fixture.supported}
            hydrated
            storageError={false}
            enabled
            onSelect={fixture.select}
          />
        </SafeAreaFrameContext.Provider>
      </SafeAreaInsetsContext.Provider>
    </QueryClientProvider>,
  );
}
beforeEach(async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.active = true;
  fixture.connected = true;
  fixture.supported = true;
  fixture.authorized = true;
  fixture.refs.mockReset();
  fixture.select.mockReset();
  fixture.refs.mockResolvedValue(observation([local, remote]));
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await page.viewport(1100, 750);
  container = document.createElement("div");
  document.body.append(container);
  root = createRegistriesRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  container.remove();
  vi.unstubAllGlobals();
});

test("uses existing themed picker, exact refs, paged reads and explicit local reset", async () => {
  for (const mode of ["light", "dark"]) {
    fixture.mode = mode;
    await act(async () => render());
    expect(fixture.refs).not.toHaveBeenCalled();
    await page.getByTestId("review-base-trigger").click();
    await expect.element(page.getByTestId(`review-base-option-${remote}`)).toBeVisible();
    await page.getByTestId(`review-base-option-${local}`).click();
    expect(fixture.select).toHaveBeenLastCalledWith(local);
    await page.getByTestId("review-base-trigger").click();
    await page.getByTestId("review-base-option-workspace-base").click();
    expect(fixture.select).toHaveBeenLastCalledWith(null);
    fixture.refs.mockClear();
  }
});
test("pages only on request and keeps search coverage truthful", async () => {
  fixture.refs
    .mockResolvedValueOnce(observation([local], "next"))
    .mockResolvedValueOnce(observation([remote]));
  await act(async () => render());
  await page.getByTestId("review-base-trigger").click();
  await expect.element(page.getByRole("button", { name: "Load more branches" })).toBeVisible();
  expect(fixture.refs).toHaveBeenCalledTimes(1);
  await page.getByRole("button", { name: "Load more branches" }).click();
  await expect.element(page.getByTestId(`review-base-option-${remote}`)).toBeVisible();
  expect(fixture.refs).toHaveBeenLastCalledWith("work", { limit: 100, cursor: "next" });
});
test.each(["unsupported", "denied", "hidden", "offline"])(
  "does not dispatch reference reads when %s",
  async (state) => {
    if (state === "unsupported") fixture.supported = false;
    if (state === "denied") fixture.authorized = false;
    if (state === "hidden") fixture.active = false;
    if (state === "offline") fixture.connected = false;
    await act(async () => render());
    if (state !== "hidden") await page.getByTestId("review-base-trigger").click();
    expect(fixture.refs).not.toHaveBeenCalled();
  },
);
test("retires a pending reference response on access loss", async () => {
  let release!: (value: ReturnType<typeof observation>) => void;
  fixture.refs.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  await act(async () => render());
  await page.getByTestId("review-base-trigger").click();
  await expect.poll(() => fixture.refs.mock.calls.length).toBe(1);
  fixture.authorized = false;
  await act(async () => render());
  await act(async () => release(observation([remote])));
  expect(document.querySelector(`[data-testid="review-base-option-${remote}"]`)).toBeNull();
  expect(fixture.select).not.toHaveBeenCalled();
});
