/** @vitest-environment jsdom */
// Added by Amble Contributors. See app/MODIFICATIONS.md.
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { PoolEntrySummary } from "@getpaseo/protocol/credential-pool";
import { CredentialPoolSection } from "./credential-pool-section";

const fixture = vi.hoisted(() => ({
  entries: [] as unknown[],
  confirmed: false,
  calls: [] as string[],
}));

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({ sessions: { host: { serverInfo: { permissions: ["daemon.manage"] } } } }),
}));
vi.mock("@/components/settings/panel-visibility", () => ({ usePanelVisible: () => true }));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
}));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));
vi.mock("./add-account-sheet", () => ({ AddAccountSheet: () => null }));
vi.mock("./external-rows", () => ({ AdoptRow: () => null, KeychainRow: () => null }));
vi.mock("./rotation-row", () => ({ RotationRow: () => null }));
vi.mock("./pool-row", () => ({
  PoolRow: ({
    entry,
    onAction,
  }: {
    entry: PoolEntrySummary;
    onAction: (entry: PoolEntrySummary, action: "remove") => void;
  }) => (
    <button type="button" onClick={() => onAction(entry, "remove")}>
      remove
    </button>
  ),
}));
vi.mock("./pool-controller", () => {
  let state: unknown;
  return {
    createPoolController: () => {
      state ??= {
        load: "ready",
        pending: false,
        snapshot: { entries: fixture.entries, strategies: {}, describesConnections: true },
      };
      return {
        subscribe: () => () => {},
        getState: () => state,
        load: async () => {},
        close: () => {},
        run: async (input: { operation: string }) => {
          fixture.calls.push(input.operation);
          return { ok: true, payload: {} };
        },
      };
    },
  };
});
vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: async (options: { message: string }) => {
    fixture.calls.push(options.message);
    return fixture.confirmed;
  },
}));

beforeEach(() => {
  vi.stubGlobal("React", React);
  fixture.calls = [];
  fixture.entries.length = 0;
  fixture.entries.push({
    id: "a",
    provider: "anthropic",
    label: "Work",
    authType: "oauth",
    source: "manual:oauth",
    priority: 0,
    status: "ok",
    requestCount: 0,
    borrowed: false,
    connection: {
      id: "claude-work",
      provider: "claude",
      kind: "account",
      enabled: true,
      cliSignIn: true,
      providerCopy: true,
      ownsSignInFolder: true,
    },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function pressRemove() {
  const view = render(<CredentialPoolSection serverId="host" />);
  fireEvent.click(view.getByText("remove"));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test("says a copy's sign-in folder is deleted, and removes nothing when declined", async () => {
  fixture.confirmed = false;

  await pressRemove();

  expect(fixture.calls).toEqual(["credentialPool.remove.copyMessage"]);
});

test("removes the copy only after the confirmation", async () => {
  fixture.confirmed = true;

  await pressRemove();

  expect(fixture.calls).toEqual(["credentialPool.remove.copyMessage", "remove"]);
});
