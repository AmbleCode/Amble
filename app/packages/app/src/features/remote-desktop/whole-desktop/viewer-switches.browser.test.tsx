import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { DesktopViewerSwitches } from "./viewer-switches";

const fixture = vi.hoisted(() => ({
  apps: [] as Array<{ sourceId: string; kind: string; title: string }>,
  settings: {
    remoteDesktopAppRow: null as boolean | null,
    remoteDesktopOneSurfaceKeyboard: false,
    remoteDesktopPointerAcceleration: false,
  },
  loading: false,
  update: vi.fn(),
  // One client for every render, as the real runtime gives.
  client: { listStreamApps: vi.fn() },
}));

vi.mock("@/hooks/use-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-settings")>()),
  useAppSettings: () => ({
    settings: fixture.settings,
    isLoading: fixture.loading,
    error: null,
    updateSettings: fixture.update,
  }),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => true,
}));

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  fixture.apps = [];
  fixture.settings = {
    remoteDesktopAppRow: null,
    remoteDesktopOneSurfaceKeyboard: false,
    remoteDesktopPointerAcceleration: false,
  };
  fixture.loading = false;
  fixture.client.listStreamApps.mockImplementation(async () => ({ sources: fixture.apps }));
  fixture.update.mockReset();
  fixture.update.mockResolvedValue(undefined);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function render() {
  const { i18n } = await import("@/i18n/i18next");
  await i18n.changeLanguage("en");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<DesktopViewerSwitches serverId="host" />));
}
const toggle = (name: string) => page.getByTestId(`remote-desktop-${name}-toggle`);
const checked = (name: string) => toggle(name).element().getAttribute("aria-checked");

test("without Quick Access apps the app row is off, and the keyboard and pointer speed are off", async () => {
  await render();
  await expect.element(page.getByText("Show app row")).toBeVisible();
  expect(checked("appRow")).toBe("false");
  expect(checked("oneSurface")).toBe("false");
  expect(checked("acceleration")).toBe("false");
  // Each says it applies to this device only.
  expect(container.textContent?.match(/Applies to this device|on this device/g)).toHaveLength(3);
  expect(container.textContent).not.toMatch(/Paseo|Lyre/);
});

test("with Quick Access apps the app row is on until the person decides", async () => {
  fixture.apps = [{ sourceId: "notes", kind: "window", title: "Notes" }];
  await render();
  await vi.waitFor(() => expect(checked("appRow")).toBe("true"));
  expect(checked("oneSurface")).toBe("false");
});

test("a saved choice wins over the apps", async () => {
  fixture.apps = [{ sourceId: "notes", kind: "window", title: "Notes" }];
  fixture.settings.remoteDesktopAppRow = false;
  await render();
  expect(checked("appRow")).toBe("false");
});

test("each switch saves only its own device-local setting", async () => {
  await render();
  await act(async () => (toggle("oneSurface").element() as HTMLElement).click());
  expect(fixture.update).toHaveBeenLastCalledWith({ remoteDesktopOneSurfaceKeyboard: true });
  await act(async () => (toggle("acceleration").element() as HTMLElement).click());
  expect(fixture.update).toHaveBeenLastCalledWith({ remoteDesktopPointerAcceleration: true });
  await act(async () => (toggle("appRow").element() as HTMLElement).click());
  expect(fixture.update).toHaveBeenLastCalledWith({ remoteDesktopAppRow: true });
  expect(fixture.update).toHaveBeenCalledTimes(3);
});

test("the switches stay empty until the saved choices have loaded", async () => {
  fixture.loading = true;
  await render();
  expect(toggle("oneSurface").element().getAttribute("aria-checked")).not.toBe("true");
  expect(fixture.update).not.toHaveBeenCalled();
});
