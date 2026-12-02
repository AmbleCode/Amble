import { expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => {
  const subscribe = vi.fn();
  const config = {
    prefixes: [],
    config: { screens: {} },
    getInitialURL: vi.fn(() => "/open-project"),
    getStateFromPath: vi.fn(),
    getPathFromState: vi.fn(),
    getActionFromState: vi.fn(),
    subscribe,
  };
  return { config, getLinkingConfig: vi.fn(() => config), getNavigationConfig: vi.fn() };
});
vi.mock("expo-router/build/getLinkingConfig", () => fixture);
import { getLinkingConfig, getNavigationConfig } from "./router-linking.vscode";

it("retains Expo's configuration while refusing ambient URL subscriptions", () => {
  const context = Object.assign(
    () => {
      throw new Error("Fixture context must not be loaded");
    },
    { keys: () => [], resolve: (id: string) => id, id: "studio-fixture" },
  );
  const args: Parameters<typeof getLinkingConfig> = [
    {
      type: "layout",
      loadRoute: () => ({}),
      children: [],
      dynamic: null,
      route: "",
      contextKey: "./_layout.tsx",
    },
    context,
    () => ({
      unstable_globalHref: "/open-project",
      pathname: "/open-project",
      params: {},
      searchParams: new URLSearchParams(),
      segments: ["open-project"],
      pathnameWithParams: "/open-project",
      isIndex: false,
    }),
    { redirects: [], skipGenerated: false, sitemap: true, notFound: true },
  ];
  const config = getLinkingConfig(...args);
  expect(fixture.getLinkingConfig).toHaveBeenCalledWith(...args);
  expect(getNavigationConfig).toBe(fixture.getNavigationConfig);
  for (const key of [
    "config",
    "prefixes",
    "getInitialURL",
    "getStateFromPath",
    "getPathFromState",
    "getActionFromState",
  ] as const)
    expect(config[key]).toBe(fixture.config[key]);
  const receive = vi.fn();
  const dispose = config.subscribe!(receive);
  if (!dispose) throw new Error("Studio subscription must return a disposer");
  dispose();
  expect(fixture.config.subscribe).not.toHaveBeenCalled();
  expect(receive).not.toHaveBeenCalled();
});
