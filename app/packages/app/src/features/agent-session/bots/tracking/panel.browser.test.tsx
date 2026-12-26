/* eslint-disable react-perf/jsx-no-new-object-as-prop -- Synthetic fixtures mount the panel with fresh props per test. */
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type {
  BotTracking,
  BotTrackingRequest,
  BotTrackingResult,
} from "@getpaseo/protocol/bot-tracking";
import { botsTrackingResources } from "@/i18n/resources/bots-tracking";
import { TrackingPanel } from "./panel";
import { useTrackings } from "./use-trackings";

vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    (typeof values?.defaultValue === "string" ? values.defaultValue : key).replace(
      /\{\{(\w+)\}\}/g,
      (_match, name: string) => String(values?.[name] ?? name),
    );
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

const BOT = "11111111-1111-4111-8111-111111111111";
const EN = botsTrackingResources.en;

const host = vi.hoisted(() => ({
  trackings: [] as BotTracking[],
  calls: [] as BotTrackingRequest[],
  fail: null as string | null,
}));

const tracking = (patch: Partial<BotTracking> = {}): BotTracking => ({
  id: "t1",
  botId: BOT,
  title: "Fare watch",
  url: "https://example.com/very/long/path/to/a/fare/page?with=a&long=query&string=that-must-wrap",
  condition: { kind: "price", below: 200 },
  intervalMinutes: 60,
  status: "paused",
  createdAt: 1,
  nextCheckAt: null,
  checks: 0,
  failures: 0,
  needsSignIn: false,
  checking: false,
  lastResult: null,
  ...patch,
});

const client = {
  async botTracking(request: BotTrackingRequest): Promise<BotTrackingResult> {
    host.calls.push(request);
    if (host.fail) throw new Error(host.fail);
    if (request.action === "list") return { type: "list", trackings: host.trackings };
    if (request.action === "create") {
      const created = tracking({
        id: `t${host.trackings.length + 1}`,
        title: request.tracking.title,
        url: request.tracking.url,
        condition: request.tracking.condition,
        intervalMinutes: request.tracking.intervalMinutes,
      });
      host.trackings = [...host.trackings, created];
      return { type: "tracking", tracking: created };
    }
    if (request.action === "remove") {
      host.trackings = host.trackings.filter((entry) => entry.id !== request.id);
      return { type: "removed", id: request.id };
    }
    if (request.action === "request_sign_in")
      return { type: "sign_in", id: request.id, status: "requested" };
    const current = host.trackings.find((entry) => entry.id === request.id);
    if (!current) throw new Error("BOT_TRACKING_NOT_FOUND");
    const next =
      request.action === "set_status"
        ? {
            ...current,
            status: request.status,
            nextCheckAt: request.status === "active" ? Date.now() + 3_600_000 : null,
          }
        : {
            ...current,
            checks: current.checks + 1,
            lastResult: {
              at: Date.now(),
              outcome: "not_matched" as const,
              route: "public" as const,
              code: null,
              summary: "Lowest price found: 240",
              notified: false,
              truncated: false,
            },
          };
    host.trackings = host.trackings.map((entry) => (entry.id === next.id ? next : entry));
    return { type: "tracking", tracking: next };
  },
};

function Harness() {
  const model = useTrackings(client, BOT);
  return <TrackingPanel model={model} botId={BOT} />;
}

const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (mounted.length) await mounted.pop()!();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
async function mount(width: number, trackings: BotTracking[] = []) {
  host.trackings = trackings;
  host.calls.length = 0;
  host.fail = null;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;overflow:auto;padding:8px;box-sizing:border-box";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  await act(async () => root.render(<Harness />));
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
}
const text = (container: HTMLElement) => container.textContent ?? "";
const noOverflow = (container: HTMLElement) =>
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
const channels = (css: string) => (css.match(/[\d.]+/g) ?? []).map(Number);
const luminance = ([r, g, b]: number[]) => {
  const lin = (v: number) =>
    v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
/** WCAG ratio of an element's text colour against its own fill composited over the card behind it. */
function pillContrast(pill: HTMLElement, card: HTMLElement) {
  const base = channels(getComputedStyle(card).backgroundColor);
  const fill = channels(getComputedStyle(pill).backgroundColor);
  const alpha = fill[3] ?? 1;
  const back = [0, 1, 2].map((i) => fill[i] * alpha + base[i] * (1 - alpha));
  const label = pill.querySelector<HTMLElement>("div[dir]") ?? pill.lastElementChild!;
  const a = luminance(back);
  const b = luminance(channels(getComputedStyle(label).color));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
const calls = (action: string) => host.calls.filter((call) => call.action === action);
const button = (container: HTMLElement, label: string) =>
  [...container.querySelectorAll<HTMLElement>("[role=button],button")].find(
    (node) => node.textContent?.trim() === label,
  );
async function press(container: HTMLElement, label: string) {
  const node = button(container, label);
  expect(node, `button ${label}`).toBeTruthy();
  await act(async () => node!.click());
}
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

for (const width of [1440, 390]) {
  test(`lists a paused Tracking with its condition, interval and no schedule, at ${width}px`, async () => {
    const container = await mount(width, [tracking()]);
    await settle();
    expect(text(container)).toContain("Fare watch");
    expect(text(container)).toContain("When a price is below 200");
    expect(text(container)).toContain(EN.int_60);
    expect(text(container)).toContain(EN.statePaused);
    expect(text(container)).toContain(EN.never);
    expect(text(container)).not.toContain("Next check");
    noOverflow(container);
  });

  test(`the panel keeps a readable width so name, text and pill stay together, at ${width}px`, async () => {
    const container = await mount(width, [tracking()]);
    await settle();
    const card = container.querySelector<HTMLElement>('[data-testid="bot-trackings"]')!;
    expect(card.getBoundingClientRect().width).toBeLessThanOrEqual(720);
    const pill = container.querySelector<HTMLElement>('[data-testid="tracking-t1-state"]')!;
    const entry = container.querySelector<HTMLElement>('[data-testid="tracking-t1"]')!;
    expect(entry.getBoundingClientRect().right - pill.getBoundingClientRect().right).toBeLessThan(
      40,
    );
    noOverflow(container);
  });

  test(`Check now, resume, pause and delete work from the list, at ${width}px`, async () => {
    const container = await mount(width, [tracking()]);
    await settle();
    await press(container, EN.now);
    await settle();
    expect(calls("check")).toHaveLength(1);
    expect(text(container)).toContain(EN.out_not_matched);
    expect(text(container)).toContain("Reason: Lowest price found: 240");

    await press(container, EN.resume);
    await settle();
    expect(calls("set_status")[0]).toMatchObject({ status: "active" });
    expect(text(container)).toContain(EN.stateActive);
    expect(text(container)).toContain("Next check");

    await press(container, EN.pause);
    await settle();
    expect(calls("set_status")[1]).toMatchObject({ status: "paused" });
    expect(text(container)).toContain(EN.statePaused);

    await press(container, EN.remove);
    expect(calls("remove")).toHaveLength(0);
    await press(container, EN.removeYes);
    await settle();
    expect(calls("remove")).toHaveLength(1);
    expect(text(container)).toContain(EN.empty);
    noOverflow(container);
  });

  test(`shows Needs sign-in, stops, and hands the browser to the owner, at ${width}px`, async () => {
    const container = await mount(width, [
      tracking({
        needsSignIn: true,
        status: "active",
        lastResult: {
          at: Date.now(),
          outcome: "needs_sign_in",
          route: null,
          code: "BOT_TRACKING_SIGN_IN",
          summary: "The page asks for a sign-in.",
          notified: false,
          truncated: false,
        },
      }),
    ]);
    await settle();
    expect(text(container)).toContain(EN.needsSignIn);
    expect(text(container)).toContain(EN.needsSignInHint);
    expect(text(container)).toContain("The page asks for a sign-in.");
    expect(text(container)).not.toContain("BOT_TRACKING_SIGN_IN");
    expect(text(container)).not.toContain("Code:");
    expect(text(container)).not.toContain("Next check");
    const pill = container.querySelector<HTMLElement>('[data-testid="tracking-t1-state"]')!;
    expect(pill.textContent).toBe(EN.needsSignIn);
    expect(
      pillContrast(pill, container.querySelector<HTMLElement>('[data-testid="bot-trackings"]')!),
    ).toBeGreaterThanOrEqual(4.5);
    for (const label of [EN.signIn, EN.now, EN.pause, EN.remove]) {
      expect(button(container, label), label).toBeTruthy();
    }
    // Sign in shares the action row, not a row of its own.
    expect(button(container, EN.signIn)!.getBoundingClientRect().top).toBe(
      button(container, EN.now)!.getBoundingClientRect().top,
    );
    await press(container, EN.signIn);
    await settle();
    expect(calls("request_sign_in")).toHaveLength(1);
    expect(text(container)).toContain(EN.signInSent);
    noOverflow(container);
  });

  test(`the create form has no preselected interval and sends nothing until valid, at ${width}px`, async () => {
    const container = await mount(width);
    await settle();
    expect(text(container)).toContain(EN.empty);
    await press(container, EN.add);
    expect(text(container)).toContain(EN.intervalPlaceholder);
    expect(text(container)).toContain(EN.intervalFloor);
    await press(container, EN.save);
    expect(text(container)).toContain(EN.errTitle);
    expect(calls("create")).toHaveLength(0);

    const title = container.querySelector<HTMLInputElement>(`[aria-label="${EN.fieldTitle}"]`);
    const url = container.querySelector<HTMLInputElement>(`[aria-label="${EN.fieldUrl}"]`);
    expect(title && url).toBeTruthy();
    await userEvent.fill(title!, "Fare watch");
    await userEvent.fill(url!, "http://example.com");
    await press(container, EN.save);
    expect(text(container)).toContain(EN.errUrl);
    expect(calls("create")).toHaveLength(0);
    // The message sits directly under its field, once, and the hint it replaces is gone.
    const errors = container.querySelectorAll<HTMLElement>(
      '[data-testid="bot-tracking-field-error"]',
    );
    expect(errors).toHaveLength(1);
    expect(text(container).split(EN.errUrl)).toHaveLength(2);
    expect(text(container)).not.toContain(EN.fieldUrlHint);
    const inputBox = url!.getBoundingClientRect();
    const errorBox = errors[0].getBoundingClientRect();
    const conditionBox = container
      .querySelector<HTMLElement>('[data-testid="bot-tracking-condition-button"]')!
      .getBoundingClientRect();
    expect(errorBox.top).toBeGreaterThanOrEqual(inputBox.bottom - 1);
    expect(errorBox.top - inputBox.bottom).toBeLessThan(24);
    expect(errorBox.bottom).toBeLessThanOrEqual(conditionBox.top);
    expect(container.querySelector('[data-testid="bot-tracking-form"]')!.lastElementChild).not.toBe(
      errors[0],
    );
    // Fixing the address brings the hint back and clears the message.
    await userEvent.fill(url!, "https://example.com");
    await press(container, EN.save);
    expect(text(container)).toContain(EN.errCondition);
    expect(text(container)).toContain(EN.fieldUrlHint);
    expect(text(container)).not.toContain(EN.errUrl);
    noOverflow(container);
  });
}

test("a host refusal is shown plainly and changes nothing", async () => {
  const container = await mount(1440, [tracking()]);
  await settle();
  host.fail = "BOT_TRACKING_DENIED";
  await press(container, EN.now);
  await settle();
  expect(text(container)).toContain(EN.errDenied);
  expect(text(container)).toContain("Fare watch");
});

test("a host without Trackings shows the unavailable note, never a list", async () => {
  host.trackings = [];
  host.fail = "BOT_TRACKING_UNAVAILABLE";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 900);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  await act(async () => root.render(<Harness />));
  await settle();
  expect(text(container)).toContain(EN.unavailable);
  expect(text(container)).not.toContain(EN.add);
  await act(async () => root.unmount());
  container.remove();
});
