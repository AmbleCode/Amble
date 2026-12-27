import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { SettingsCard } from "@/components/settings";
import { i18n } from "@/i18n/i18next";
import {
  HostRuntimeStore,
  HostRuntimeStoreProvider,
  type HostRuntimeSnapshot,
} from "@/runtime/host-runtime";
import { useSessionStore, type SessionState } from "@/stores/session-store";
import { BotTakeoverSetting } from "./takeover-setting";

const NARROW = { width: 520, padding: 12 };
const title = "Allow Bot take-over from other devices";

let cleanup: (() => Promise<void>) | undefined;
afterEach(async () => {
  await cleanup?.();
  cleanup = undefined;
});

test("shows the computer's switch, on by default, and saves what the owner picks", async () => {
  let allowed = true;
  const botLiveBrowser = vi.fn(async (request: { action: string; allowed?: boolean }) => {
    if (request.action === "set_takeover_access") allowed = request.allowed === true;
    return { takeoverAllowed: allowed };
  });
  const store = new HostRuntimeStore();
  vi.spyOn(store, "getSnapshot").mockReturnValue({
    client: { botLiveBrowser } as unknown as HostRuntimeSnapshot["client"],
  } as HostRuntimeSnapshot);
  const sessions = useSessionStore.getState().sessions;
  useSessionStore.setState({
    sessions: {
      "main-pc": { serverInfo: { features: { botRemoteTakeover: true } } } as SessionState,
    },
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const queries = new QueryClient();
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
    queries.clear();
    useSessionStore.setState({ sessions });
  };
  await act(async () =>
    root.render(
      <I18nextProvider i18n={i18n}>
        <HostRuntimeStoreProvider store={store}>
          <QueryClientProvider client={queries}>
            <View style={NARROW}>
              <SettingsCard>
                <BotTakeoverSetting serverId="main-pc" />
              </SettingsCard>
            </View>
          </QueryClientProvider>
        </HostRuntimeStoreProvider>
      </I18nextProvider>,
    ),
  );
  const toggle = page.getByRole("switch", { name: title });
  await expect.element(toggle).toBeChecked();
  const shots = import.meta.env.VITE_AMBLE_PANE_SHOTS;
  if (shots) await page.screenshot({ path: `${shots}/takeover-setting-on.png` });
  await toggle.click();
  await expect.element(toggle).not.toBeChecked();
  expect(botLiveBrowser).toHaveBeenCalledWith({
    action: "set_takeover_access",
    botId: "computer",
    allowed: false,
  });
  if (shots) await page.screenshot({ path: `${shots}/takeover-setting-off.png` });
});
