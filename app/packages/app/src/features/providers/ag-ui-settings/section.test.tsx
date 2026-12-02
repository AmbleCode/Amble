/**
 * @vitest-environment jsdom
 */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgUiProvidersSection } from "./section";

const state = vi.hoisted(() => ({
  features: undefined as Record<string, boolean> | undefined,
  permissions: [] as string[],
  client: undefined as object | undefined,
  calls: [] as unknown[],
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { defaultValue?: string }) => values?.defaultValue ?? key,
  }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (value: unknown) => unknown) =>
    select({
      sessions: {
        "server-1": { serverInfo: { features: state.features, permissions: state.permissions } },
      },
    }),
}));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => state.client }));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section data-testid="section">
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));
vi.mock("./panel", () => ({ AgUiProvidersPanel: () => <div data-testid="panel" /> }));

let root: Root | undefined;
let container: HTMLElement | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

async function render(serverId = "server-1") {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root!.render(<AgUiProvidersSection serverId={serverId} />));
  return container;
}

const client = () => ({
  agUiProviders: async (request: unknown) => {
    state.calls.push(request);
    return { type: "providers", providers: [] };
  },
});

describe("remote agents section visibility (COMPAT agUiProviders)", () => {
  it("shows only on a capable host, for an Owner, with a client", async () => {
    state.features = { agUiProviders: true };
    state.permissions = ["daemon.manage"];
    state.client = client();
    expect((await render()).querySelector('[data-testid="panel"]')).not.toBeNull();
  });

  it("shows nothing on a host that does not advertise the capability, and asks it nothing", async () => {
    state.features = {};
    state.permissions = ["daemon.manage"];
    state.client = client();
    state.calls.length = 0;
    expect((await render()).querySelector('[data-testid="section"]')).toBeNull();
    expect(state.calls).toEqual([]);
  });

  it("shows nothing when the flag is explicitly false or the features are absent", async () => {
    state.permissions = ["daemon.manage"];
    state.client = client();
    for (const features of [{ agUiProviders: false }, undefined]) {
      state.features = features;
      expect((await render()).querySelector('[data-testid="section"]')).toBeNull();
      await act(async () => root?.unmount());
      container?.remove();
    }
  });

  it("shows nothing for a Viewer even on a capable host", async () => {
    state.features = { agUiProviders: true };
    state.permissions = ["agent.read"];
    state.client = client();
    expect((await render()).querySelector('[data-testid="section"]')).toBeNull();
  });

  it("shows nothing before the host connection exists", async () => {
    state.features = { agUiProviders: true };
    state.permissions = ["daemon.manage"];
    state.client = undefined;
    expect((await render()).querySelector('[data-testid="section"]')).toBeNull();
  });
});
