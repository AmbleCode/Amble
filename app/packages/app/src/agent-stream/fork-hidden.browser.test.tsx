import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { PortalProvider } from "@gorhom/portal";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ToastProvider } from "@/contexts/toast-context";
import { ForkHiddenProvider } from "@/hooks/fork-chat-destination";
import { i18n } from "@/i18n/i18next";
import { createPaneFocusContextValue, PaneFocusProvider } from "@/panels/pane-context";
import type { StreamItem } from "@/types/stream";
import { AgentStreamView } from "./view";

void i18n;
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock("expo-router", () => ({
  router: { push: () => {}, navigate: () => {}, replace: () => {} },
  useRouter: () => ({ push: () => {}, navigate: () => {}, replace: () => {} }),
  usePathname: () => "/",
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
}));

const reply: StreamItem = {
  kind: "assistant_message",
  id: "reply",
  messageId: "reply",
  text: "Done.",
  timestamp: new Date(2026, 10, 6, 23, 11),
};

const paneFocus = createPaneFocusContextValue({ isWorkspaceFocused: true, isPaneFocused: true });

async function mountStream(forkHidden: boolean) {
  await page.viewport(900, 700);
  const host = document.createElement("div");
  host.style.cssText = "width:880px;height:620px;display:flex;flex-direction:column";
  document.body.append(host);
  const root = createRegistriesRoot(host);
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <PortalProvider>
          <ToastProvider>
            <PaneFocusProvider value={paneFocus}>
              <ForkHiddenProvider value={forkHidden}>
                <AgentStreamView
                  agentId="agent"
                  serverId="host"
                  context={{ serverId: "host", id: "agent", status: "idle", cwd: "/work" }}
                  streamItems={[reply]}
                  pendingPermissions={new Map()}
                  turnPresentation={{
                    isActive: false,
                    isCancelling: false,
                    startedAt: null,
                    turnId: null,
                  }}
                />
              </ForkHiddenProvider>
            </PaneFocusProvider>
          </ToastProvider>
        </PortalProvider>
      </QueryClientProvider>,
    );
  });
  await expect.element(page.getByRole("button", { name: "Copy turn" })).toBeVisible();
  return () => {
    act(() => root.unmount());
    host.remove();
  };
}

const fork = () => page.getByRole("button", { name: "Fork chat from here" }).elements();

test("offers Fork on a reply in an ordinary chat and not in a one-conversation chat", async () => {
  const closeOrdinary = await mountStream(false);
  expect(fork()).toHaveLength(1);
  closeOrdinary();

  const closeBot = await mountStream(true);
  expect(fork()).toHaveLength(0);
  closeBot();
});
