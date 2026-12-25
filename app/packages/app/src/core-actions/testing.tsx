import { type ReactNode, useState } from "react";
import { render, type RenderOptions, type RenderResult } from "@testing-library/react";
import { createRoot, type Root } from "react-dom/client";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { PortalProvider } from "@gorhom/portal";
import { ActionRegistryProvider } from "@/actions";
import { KeybindingRegistryProvider } from "@/keyboard";
import type { ShortcutOverrides } from "@/keyboard/shortcut-override-store";
import { createCoreRegistries, type CoreRegistries } from "./internal/provider";

export interface RecordedDispatch {
  actionId: string;
  index?: number;
}

/**
 * The core registries with a handler on every action that records what ran,
 * for tests that drive real keys through the real binding table.
 */
export function createRecordingCoreRegistries(overrides: ShortcutOverrides = {}): CoreRegistries & {
  ran: RecordedDispatch[];
  /** The action ids that ran, in order. */
  ranIds(): string[];
} {
  const core = createCoreRegistries();
  core.keybindings.setOverrides(overrides);
  const ran: RecordedDispatch[] = [];
  for (const action of core.actions.listActions()) {
    core.actions.registerHandler(action.id, ({ actionId, index }) => {
      ran.push(index === undefined ? { actionId } : { actionId, index });
    });
  }
  return { ...core, ran, ranIds: () => ran.map((entry) => entry.actionId) };
}

/**
 * The app's registries and sheet hosts for a component test, without the override storage
 * `CoreActionsProvider` reads. Every overlay that registers keys, such as a menu, dialog or the
 * Command Center, needs the registries to cover the app while open, and every compact sheet needs
 * the portal and bottom-sheet providers the app mounts at its root (`RootOverlayProviders`).
 */
export function CoreRegistriesProvider({
  registries,
  children,
}: {
  registries?: CoreRegistries;
  children: ReactNode;
}) {
  const [core] = useState(() => registries ?? createCoreRegistries());
  return (
    <ActionRegistryProvider actions={core.actions} scopes={core.scopes}>
      <KeybindingRegistryProvider keybindings={core.keybindings}>
        <PortalProvider>
          <BottomSheetModalProvider>{children}</BottomSheetModalProvider>
        </PortalProvider>
      </KeybindingRegistryProvider>
    </ActionRegistryProvider>
  );
}

/** A React root whose tree sits inside the app's registries, as every screen does in the app. */
export function createRegistriesRoot(container: Element): Root {
  const root = createRoot(container);
  return {
    render: (node) => root.render(<CoreRegistriesProvider>{node}</CoreRegistriesProvider>),
    unmount: () => root.unmount(),
  };
}

/**
 * Testing Library's `render` with the app's registries around the tree, and around the tree a
 * `rerender` draws. A `wrapper` option goes outside the registries, the way app-wide context such
 * as the query client sits outside the root overlay providers, so portaled sheets still reach it.
 */
export function renderWithRegistries(ui: ReactNode, options?: RenderOptions): RenderResult {
  const Outer = options?.wrapper;
  const wrapper = ({ children }: { children?: ReactNode }) =>
    Outer ? (
      <Outer>
        <CoreRegistriesProvider>{children}</CoreRegistriesProvider>
      </Outer>
    ) : (
      <CoreRegistriesProvider>{children}</CoreRegistriesProvider>
    );
  return render(ui, { ...options, wrapper });
}
