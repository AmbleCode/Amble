/**
 * @vitest-environment jsdom
 */
import { i18n as testI18n } from "@/i18n/i18next";
import React from "react";
import { act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { ExecutionLocationBadge } from "./execution-location-badge";

void testI18n;

vi.hoisted(() => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
});

const state = vi.hoisted(() => ({
  location: null as null | { kind: "local" } | { kind: "remote" | "cloud"; name: string },
  requested: [] as Array<string | null | undefined>,
  hosts: [] as Array<{
    serverId: string;
    platform?: string;
    appearance: { color: string; icon?: string };
  }>,
}));

vi.mock("./use-execution-location", () => ({
  useExecutionLocation: (serverId: string | null | undefined) => {
    state.requested.push(serverId);
    return state.location;
  },
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => state.hosts,
}));

vi.mock("@/hosts/host-icon-glyph", () => ({
  HostIconGlyph: ({ icon }: { icon?: unknown }) => (
    <span data-testid="host-icon-glyph">{String(icon)}</span>
  ),
}));

let root: Root | null = null;
let host: HTMLElement | null = null;

function render(serverId: string) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<ExecutionLocationBadge serverId={serverId} />));
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  state.location = null;
  state.requested = [];
  state.hosts = [];
});

describe("ExecutionLocationBadge", () => {
  it("renders nothing when the location is unknown", () => {
    render("srv-1");
    expect(host!.querySelector('[data-testid="execution-location"]')).toBeNull();
  });

  it("shows text and an icon with an accessible name for this computer", () => {
    state.location = { kind: "local" };
    render("srv-1");
    const el = host!.querySelector('[data-testid="execution-location"]')!;
    expect(el.getAttribute("aria-label")).toBe("Running on this computer");
    expect(el.textContent).toContain("Running on this computer");
  });

  it("names the Cloud computer", () => {
    state.location = { kind: "cloud", name: "dev-box" };
    render("srv-2");
    const el = host!.querySelector('[data-testid="execution-location"]')!;
    expect(el.getAttribute("aria-label")).toBe("Running on Amble Cloud: dev-box");
  });

  it("names a paired computer and asks about the bound host only", () => {
    state.location = { kind: "remote", name: "Studio Mac" };
    render("srv-3");
    expect(host!.textContent).toContain("Running on Studio Mac");
    expect(state.requested.every((id) => id === "srv-3")).toBe(true);
  });

  it("draws the computer's configured icon instead of a generic one", () => {
    state.location = { kind: "local" };
    state.hosts = [
      {
        serverId: "srv-1",
        platform: "windows",
        appearance: { color: "none", icon: "laptop" },
      },
    ];
    render("srv-1");
    expect(host!.querySelector('[data-testid="host-icon-glyph"]')?.textContent).toBe("laptop");
  });

  it("falls back to the computer's OS mark when no icon was chosen", () => {
    state.location = { kind: "local" };
    state.hosts = [{ serverId: "srv-1", platform: "windows", appearance: { color: "none" } }];
    render("srv-1");
    expect(host!.querySelector('[data-testid="host-icon-glyph"]')?.textContent).toBe("windows");
  });
});
