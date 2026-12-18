import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BrowserPane } from "@/desktop/browser/pane";
import { useBrowserStore } from "@/desktop/browser/store";
import { RemoteStudioSession } from "./remote-studio";

const fixture = vi.hoisted(() => ({ bridge: null as unknown }));
vi.mock("expo-router", () => {
  const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn() };
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: () => ({}),
    useGlobalSearchParams: () => ({}),
    usePathname: () => "/",
    useFocusEffect: (effect: () => void) => React.useEffect(effect, [effect]),
  };
});
vi.mock("@/features/app-development/app-preview", async () => ({
  getStudioPreviewBridge: () => fixture.bridge,
  HostedRenderedViewer: (await import("./hosted-rendered-viewer")).HostedRenderedViewer,
}));
vi.mock("@/hosts/add-host", () => ({ useAddHost: () => () => undefined }));
vi.mock("./account-pairing", () => ({ useAccountPairing: () => null }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ onPress, children }: { onPress(): void; children: React.ReactNode }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("react-i18next", async (original) => ({
  ...(await original<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("react-native-unistyles", async (original) => ({
  ...(await original<typeof import("react-native-unistyles")>()),
  StyleSheet: { create: () => ({}) },
  useUnistyles: () => ({ theme: { colors: {} } }),
}));

function createBridge(viewerId: string) {
  return {
    open: vi.fn(async () => ({
      viewerId,
      url: "about:blank",
      partition: `amble-rendered-${viewerId}`,
    })),
    state: vi.fn(async () => ({ state: "ready" })),
    close: vi.fn(async () => undefined),
    renderedFrame: vi.fn(async () => new Uint8Array([0xff, 0xd8, 0xff, 0xd9])),
    renderedInput: vi.fn(async () => undefined),
  };
}

const target = { serverId: "host", workspaceId: "project", scriptName: "preview" };

test("a Studio lease mounts the real rendered viewer and requests a frame through the pane entry", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const viewerId = "a".repeat(32);
  const browserId = useBrowserStore.getState().createBrowser({ initialUrl: "about:blank" });
  const bridge = createBridge(viewerId);
  fixture.bridge = bridge;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <RemoteStudioSession browserId={browserId} bridge={bridge} target={target}>
          <BrowserPane browserId={browserId} serverId="host" workspaceId="project" cwd={null} />
        </RemoteStudioSession>,
      ),
    );
    expect(useBrowserStore.getState().browsersById[browserId]).toMatchObject({
      url: "about:blank",
      profilePartition: `amble-rendered-${viewerId}`,
    });
    await expect.element(page.getByRole("img", { name: "Interactive app preview" })).toBeVisible();
    await vi.waitFor(() => expect(bridge.renderedFrame).toHaveBeenCalledWith({ viewerId }));
  } finally {
    await act(async () => root.unmount());
    container.remove();
    fixture.bridge = null;
    vi.unstubAllGlobals();
  }
});
