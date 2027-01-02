/**
 * @vitest-environment jsdom
 */
import { Portal } from "@gorhom/portal";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

// Gorhom draws sheets in a portal host of its own, above whatever sits inside its provider.
vi.mock("@gorhom/bottom-sheet", async () => {
  const { PortalProvider } = await import("@gorhom/portal");
  return {
    BottomSheetModalProvider: ({ children }: { children?: ReactNode }) => (
      <PortalProvider rootHostName="sheets">{children}</PortalProvider>
    ),
  };
});
vi.mock("@/contexts/toast-context", () => ({
  ToastProvider: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("@/features/workspaces/workspace-management/shell/index", () => ({
  WorkspaceToolsModelsProvider: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("@/actions", () => ({ useActionRegistry: () => ({}) }));
vi.mock("@/stores/keyboard-shortcuts-store", () => ({ useKeyboardShortcutsStore: () => null }));

import { useCommandCenterContributions } from "@/command-center/provider";
import { RootOverlayProviders } from "@/components/root-overlay-providers";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function RegistersCommands() {
  useCommandCenterContributions();
  return <span>chat in sheet</span>;
}

it("keeps the command registry available inside root-hosted sheets", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <RootOverlayProviders>
        <Portal hostName="sheets">
          <RegistersCommands />
        </Portal>
      </RootOverlayProviders>,
    );
  });
  expect(container.textContent).toContain("chat in sheet");
  await act(async () => root.unmount());
  container.remove();
});
