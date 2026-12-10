import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { AddAllChats } from "./add-all";
import type { ProviderHistoryClient } from "./model";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let host: HTMLDivElement;

beforeEach(async () => {
  vi.stubGlobal("React", React);
  await i18n.changeLanguage("en");
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const entry = (id: string, cwd: string) => ({ providerId: "codex", providerHandleId: id, cwd });
const press = (testId: string) =>
  act(async () => host.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.click());

describe("Add all chats", () => {
  it("adds every chat of the provider in its own folder, only once pressed", async () => {
    const pages = [[entry("a", "/one"), entry("b", "/two")], []];
    const fetch = vi.fn(async () => ({ entries: pages.shift() ?? [] }));
    const add = vi.fn(async () => ({}));
    const onAdded = vi.fn();
    const client = {
      fetchRecentProviderSessions: fetch,
      importAgent: add,
    } as unknown as ProviderHistoryClient;
    act(() =>
      root.render(
        <AddAllChats
          client={client}
          provider={{ provider: "codex", label: "Codex" }}
          onAdded={onAdded}
        />,
      ),
    );
    expect(host.textContent).toContain("Add all Codex chats");
    expect(fetch).not.toHaveBeenCalled();
    await press("import-session-add-all");
    await expect.poll(() => host.textContent).toContain("Available history added");
    expect(add.mock.calls.map((call) => (call as unknown as [{ cwd: string }])[0].cwd)).toEqual([
      "/one",
      "/two",
    ]);
    expect(host.textContent).toContain("2 conversations added to Amble.");
    expect(onAdded).toHaveBeenCalled();
  });

  it("says when history cannot be read, and offers another try", async () => {
    const client = {
      fetchRecentProviderSessions: vi.fn(async () => {
        throw new Error("offline");
      }),
      importAgent: vi.fn(),
    } as unknown as ProviderHistoryClient;
    act(() =>
      root.render(
        <AddAllChats
          client={client}
          provider={{ provider: "codex", label: "Codex" }}
          onAdded={vi.fn()}
        />,
      ),
    );
    await press("import-session-add-all");
    await expect.poll(() => host.textContent).toContain("History could not be read.");
    expect(host.querySelector('[data-testid="import-session-add-all-retry"]')).not.toBeNull();
  });
});
