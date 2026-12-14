/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CredentialPoolSection } from "./credential-pool-section";

const fixture = vi.hoisted(() => ({
  pool: false,
  connected: true,
  permissions: null as string[] | null,
}));

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => fixture.pool }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: fixture.permissions
        ? { host: { serverInfo: { permissions: fixture.permissions } } }
        : {},
    }),
}));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));
vi.mock("./add-account-sheet", () => ({ AddAccountSheet: () => null }));
vi.mock("./external-rows", () => ({ AdoptRow: () => null, KeychainRow: () => null }));
vi.mock("./pool-row", () => ({ PoolRow: () => null }));
vi.mock("./rotation-row", () => ({ RotationRow: () => null }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: async () => false }));

beforeEach(() => {
  vi.stubGlobal("React", React);
  fixture.pool = false;
  fixture.connected = true;
  fixture.permissions = null;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function shownBy() {
  const view = render(<CredentialPoolSection serverId="host" />);
  expect(view.getByText("credentialPool.title")).toBeTruthy();
  return view;
}

test("shows the list's loading line until the computer has described itself", () => {
  expect(shownBy().getByText("credentialPool.loading")).toBeTruthy();
});

test("asks for an update on a computer without the list", () => {
  fixture.permissions = ["daemon.manage"];
  expect(shownBy().getByText("credentialPool.updateHost")).toBeTruthy();
});

test("tells a session without owner access why there is no list", () => {
  fixture.permissions = [];
  expect(shownBy().getByText("credentialPool.ownerOnly")).toBeTruthy();
  cleanup();
  // Access lost while the computer still advertises the list.
  fixture.pool = true;
  expect(shownBy().getByText("credentialPool.ownerOnly")).toBeTruthy();
});

test("says the computer is offline", () => {
  fixture.connected = false;
  expect(shownBy().getByText("credentialPool.offlineTitle")).toBeTruthy();
});
