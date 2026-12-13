import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { WaitingRowView } from "./waiting-row";
import { AUTO_RESTART_PROMPT, type WaitingRow } from "./model";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const NOW = new Date("2026-12-04T21:00:00.000Z");
const CHAT = "11111111-1111-4111-8111-111111111111";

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

const actions = {
  onCancel: vi.fn(),
  onSendNow: vi.fn(),
  onLater: vi.fn(),
  onPause: vi.fn(),
  onEdit: vi.fn(),
  onSendAgain: vi.fn(),
};

function row(overrides: Partial<WaitingRow> = {}): WaitingRow {
  return {
    key: `local:schedule-1`,
    kind: "waiting",
    at: "2026-12-04T21:12:00.000Z",
    title: "Fix the parser",
    account: "Gemini Key",
    serverName: "This computer",
    schedule: {
      id: "schedule-1",
      name: "Auto Restart: will continue at 9:12 PM on Gemini Key",
      prompt: "continue",
      cadence: { type: "at", at: "2026-12-04T21:12:00.000Z" },
      target: { type: "agent", agentId: CHAT },
      status: "active",
      createdAt: "2026-12-04T20:00:00.000Z",
      updatedAt: "2026-12-04T20:00:00.000Z",
      nextRunAt: "2026-12-04T21:12:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: 1,
      serverId: "local",
      serverName: "This computer",
    },
    ...overrides,
  };
}

function render(value: WaitingRow): HTMLElement {
  for (const action of Object.values(actions)) action.mockClear();
  act(() =>
    root.render(<WaitingRowView row={value} now={NOW.getTime()} locale="en-US" {...actions} />),
  );
  const element = host.querySelector(`[data-testid="waiting-row-${value.schedule.id}"]`);
  if (!(element instanceof HTMLElement)) throw new Error("waiting row did not render");
  return element;
}

function button(testID: string): HTMLElement {
  const element = host.querySelector(`[data-testid="${testID}"]`);
  if (!(element instanceof HTMLElement)) throw new Error(`${testID} did not render`);
  return element;
}

describe("waiting row", () => {
  it("names the chat, the time, the account and the countdown", () => {
    const value = row();
    const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(
      new Date(value.at),
    );
    const element = render(value);
    expect(element.textContent).toContain("Fix the parser");
    expect(element.textContent).toContain(`${clock} · Gemini Key · This computer`);
    expect(element.textContent).toContain("in 12m");
  });

  it("says when the account is back for a continuation waiting on usage", () => {
    const value = row({ schedule: { ...row().schedule, prompt: AUTO_RESTART_PROMPT } });
    const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(
      new Date(value.at),
    );
    expect(render(value).textContent).toContain(`Back at ${clock} · Gemini Key`);
  });

  it("keeps the plain time for a message set for a time", () => {
    const value = row({
      account: null,
      schedule: { ...row().schedule, name: "Send later: Fix the parser" },
    });
    const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(
      new Date(value.at),
    );
    const text = render(value).textContent ?? "";
    expect(text).toContain(`${clock} · This computer`);
    expect(text).not.toContain("Back at");
  });

  it("says when usage is back for a reset message once the time is known", () => {
    const reset = row({
      account: null,
      at: "2026-12-04T21:40:00.000Z",
      schedule: {
        ...row().schedule,
        name: "Send later: Fix the parser",
        cadence: {
          type: "atReset",
          connectionId: "claude",
          anchorResetsAt: "2026-12-04T21:40:00.000Z",
        },
      },
    });
    const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(
      new Date(reset.at),
    );
    expect(render(reset).textContent).toContain(`Back at ${clock}`);
    const passed = { ...reset, at: "2026-12-04T20:40:00.000Z" };
    expect(render(passed).textContent).toContain("When usage resets");
  });

  it("offers send now, ten more minutes, pause, edit and cancel", () => {
    render(row());
    act(() => button("waiting-send-now-schedule-1").click());
    act(() => button("waiting-later-schedule-1").click());
    act(() => button("waiting-pause-schedule-1").click());
    act(() => button("waiting-edit-schedule-1").click());
    act(() => button("waiting-cancel-schedule-1").click());
    expect(actions.onSendNow).toHaveBeenCalledTimes(1);
    expect(actions.onLater).toHaveBeenCalledTimes(1);
    expect(actions.onPause).toHaveBeenCalledTimes(1);
    expect(actions.onEdit).toHaveBeenCalledTimes(1);
    expect(actions.onCancel).toHaveBeenCalledTimes(1);
  });

  it("shows a not-sent continuation with Send again only", () => {
    const element = render(
      row({
        key: "local:schedule-2",
        kind: "not-sent",
        at: "2026-12-04T20:40:00.000Z",
        schedule: {
          ...row().schedule,
          id: "schedule-2",
          status: "completed",
          nextRunAt: null,
          lastRunAt: "2026-12-04T20:05:00.000Z",
        },
      }),
    );
    expect(element.textContent).toContain("Not sent");
    expect(button("waiting-send-again-schedule-2")).toBeTruthy();
    expect(host.querySelector('[data-testid="waiting-send-now-schedule-2"]')).toBeNull();
    expect(host.querySelector('[data-testid="waiting-cancel-schedule-2"]')).toBeNull();
    act(() => button("waiting-send-again-schedule-2").click());
    expect(actions.onSendAgain).toHaveBeenCalledTimes(1);
  });

  it("fits a narrow window", async () => {
    await page.viewport(390, 844);
    host.style.width = "358px";
    host.style.padding = "16px";
    render(row({ title: "Continue the interrupted release build and summarise every failure" }));
    expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth);
  });
});
