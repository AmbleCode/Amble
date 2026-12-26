import React, { act, useState } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { PortalProvider } from "@gorhom/portal";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { View } from "react-native";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { AgentStreamView } from "@/agent-stream/view";
import { ToastProvider } from "@/contexts/toast-context";
import { i18n } from "@/i18n/i18next";
import { MobilePanelsProvider } from "@/mobile-panels/provider";
import { createPaneFocusContextValue, PaneFocusProvider } from "@/panels/pane-context";
import type { StreamItem } from "@/types/stream";
import { resolveComposerTrackTailClearance } from "./pill-styles";
import { ComposerTrackBar } from "./tracks";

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
  text: Array.from({ length: 40 }, (_, line) => `Line ${line + 1}`).join("\n\n"),
  timestamp: new Date(2026, 10, 6, 23, 11),
};

const paneFocus = createPaneFocusContextValue({ isWorkspaceFocused: true, isPaneFocused: true });
const PANE = { flex: 1, minHeight: 0 } as const;

function Chat({ pillHeight }: { pillHeight: number }) {
  const [barHeight, setBarHeight] = useState(0);
  return (
    <View style={PANE}>
      <AgentStreamView
        agentId="agent"
        serverId="host"
        context={{ serverId: "host", id: "agent", status: "idle", cwd: "/work" }}
        streamItems={[reply]}
        pendingPermissions={new Map()}
        turnPresentation={{ isActive: false, isCancelling: false, startedAt: null, turnId: null }}
        bottomOverlayTailClearance={resolveComposerTrackTailClearance(true, barHeight)}
      />
      <ComposerTrackBar onHeightChange={setBarHeight}>
        <View testID="pill" style={{ width: 80, height: pillHeight }} />
      </ComposerTrackBar>
    </View>
  );
}

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
});

async function mountChat(pillHeight: number) {
  await page.viewport(390, 700);
  host = document.createElement("div");
  host.style.cssText = "width:390px;height:640px;display:flex;flex-direction:column";
  document.body.append(host);
  root = createRegistriesRoot(host);
  await act(async () => {
    root?.render(
      <QueryClientProvider client={new QueryClient()}>
        <PortalProvider>
          <ToastProvider>
            <PaneFocusProvider value={paneFocus}>
              <MobilePanelsProvider>
                <Chat pillHeight={pillHeight} />
              </MobilePanelsProvider>
            </PaneFocusProvider>
          </ToastProvider>
        </PortalProvider>
      </QueryClientProvider>,
    );
  });
  await expect.element(page.getByRole("button", { name: "Copy turn" })).toBeVisible();
}

// The pills are 32px; larger text makes them taller, and the transcript has to follow.
test.each([32, 72])("ends the transcript clear of a %ipx pill row", async (pillHeight) => {
  await mountChat(pillHeight);
  await expect
    .poll(() => {
      const footer = page.getByRole("button", { name: "Copy turn" }).element();
      const pill = page.getByTestId("pill").element();
      return pill.getBoundingClientRect().top - footer.getBoundingClientRect().bottom;
    })
    .toBeGreaterThan(0);
});
