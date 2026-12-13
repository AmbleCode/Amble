import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import WaitingRoute from "@/app/waiting";
import type { WaitingRow } from "./model";
import { WaitingSection } from "./waiting-section";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const fixture = vi.hoisted(() => ({ redirects: [] as string[], paused: [] as string[] }));
vi.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => {
    fixture.redirects.push(href);
    return null;
  },
}));
vi.mock("@/hooks/use-schedule-mutations", () => ({
  useScheduleMutations: () => ({
    pauseSchedule: async (id: string) => {
      fixture.paused.push(id);
    },
  }),
}));

let root: Root;
let host: HTMLDivElement;

beforeEach(async () => {
  vi.stubGlobal("React", React);
  await i18n.changeLanguage("en");
  fixture.redirects = [];
  fixture.paused = [];
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const row = {
  key: "local:one",
  kind: "waiting",
  at: "2099-01-01T10:00:00.000Z",
  title: "Fix the parser",
  account: null,
  serverName: "This computer",
  schedule: {
    id: "one",
    serverId: "local",
    serverName: "This computer",
    name: null,
    prompt: "continue",
    cadence: { type: "at", at: "2099-01-01T10:00:00.000Z" },
    status: "active",
    target: { type: "agent", agentId: "agent-one" },
  },
} as unknown as WaitingRow;

describe("the Waiting section of Schedules", () => {
  it("draws nothing at all when nothing waits", () => {
    act(() => root.render(<WaitingSection rows={[]} onEdit={vi.fn()} />));
    expect(host.innerHTML).toBe("");
  });

  it("names itself and lists what waits, and can pause a message", async () => {
    act(() => root.render(<WaitingSection rows={[row]} onEdit={vi.fn()} />));
    expect(host.querySelector('[role="heading"]')?.textContent).toBe("Waiting");
    expect(host.textContent).toContain("Fix the parser");
    const pause = host.querySelector<HTMLElement>('[data-testid="waiting-pause-one"]');
    await act(async () => pause?.click());
    expect(fixture.paused).toEqual(["one"]);
  });

  it("sends an old Waiting link to Schedules", () => {
    act(() => root.render(<WaitingRoute />));
    expect(fixture.redirects).toContain("/schedules");
  });
});
