/* eslint-disable react-perf/jsx-no-new-object-as-prop -- Synthetic fixtures mount the editor with fresh props per test. */
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type {
  EventTriggerViewWire,
  EventTriggersRequest,
  EventTriggersResult,
} from "@getpaseo/protocol/event-triggers";
import { eventTriggersResources } from "@/i18n/resources/event-triggers";
import { CheckInsSection } from "../../agent-session/bots/check-ins/section";
import type { CheckInsModel } from "../../agent-session/bots/check-ins/use-check-ins";
import { EventTriggerForm, EventTriggerList } from "./editor";
import { useEventTriggers } from "./use-event-triggers";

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

const EN = eventTriggersResources.en;
const AGENT = "11111111-1111-4111-8111-111111111111";
const OTHER_AGENT = "22222222-2222-4222-8222-222222222222";
const VENDOR_SECRET = "vendor-secret-SECRET-9f8e7d";
const TOKEN = "lyre_wh_TOKEN-abcdefghijklmnopqrstuvwxyz0123456789ABC";
const SIGNING = "whsec_SIGNING-abcdefghijklmnopqrstuvwxyz0123456789ABCDE=";

const host = vi.hoisted(() => ({
  triggers: [] as EventTriggerViewWire[],
  calls: [] as EventTriggersRequest[],
  fail: null as string | null,
  count: 0,
}));

const view = (patch: Partial<EventTriggerViewWire> = {}): EventTriggerViewWire => ({
  id: "t-existing",
  agentId: AGENT,
  name: "Deploy finished",
  instruction: "Check the deploy and tell me if it failed.",
  mode: "ask",
  source: { kind: "webhook" },
  state: "paused",
  expiresAt: "2026-12-01T00:00:00.000Z",
  deliveries: 0,
  last: null,
  ...patch,
});

/** A host double that, like the real one, never returns a secret except once in `issued`. */
const client = {
  async eventTriggers(request: EventTriggersRequest): Promise<EventTriggersResult> {
    host.calls.push(request);
    if (host.fail) throw new Error(host.fail);
    let issued: EventTriggersResult["issued"];
    if (request.action === "create") {
      host.count += 1;
      const id = `t-${host.count}`;
      host.triggers = [
        ...host.triggers,
        view({
          id,
          agentId: request.agentId,
          name: request.name,
          instruction: request.instruction,
          mode: request.mode,
          source:
            request.source.kind === "webhook"
              ? { kind: "webhook" }
              : {
                  kind: "vendor",
                  provider: request.source.provider,
                  events: request.source.events,
                  filters: request.source.filters,
                  senders: request.source.senders,
                  hasSecret: true,
                },
        }),
      ];
      issued =
        request.source.kind === "webhook"
          ? {
              id,
              path: "/api/schedule-webhooks/receive/11111111-2222-4333-8444-555555555555",
              token: TOKEN,
              signingSecret: SIGNING,
            }
          : { id, path: "/api/schedule-webhooks/receive/66666666-2222-4333-8444-555555555555" };
    } else if (request.action === "set_enabled") {
      host.triggers = host.triggers.map((entry) =>
        entry.id === request.id ? { ...entry, state: request.enabled ? "on" : "paused" } : entry,
      );
    } else if (request.action === "update") {
      host.triggers = host.triggers.map((entry) =>
        entry.id === request.id
          ? {
              ...entry,
              name: request.name ?? entry.name,
              instruction: request.instruction ?? entry.instruction,
              state: entry.state === "review" ? "on" : entry.state,
            }
          : entry,
      );
    } else if (request.action === "rotate") {
      host.triggers = host.triggers.map((entry) =>
        entry.id === request.id ? { ...entry, state: "paused" } : entry,
      );
      issued = {
        id: request.id,
        path: "/api/schedule-webhooks/receive/11111111-2222-4333-8444-555555555555",
        token: TOKEN,
        signingSecret: SIGNING,
      };
    } else if (request.action === "set_secret") {
      host.triggers = host.triggers.map((entry) =>
        entry.id === request.id ? { ...entry, state: "paused" } : entry,
      );
    } else if (request.action === "delete") {
      host.triggers = host.triggers.filter((entry) => entry.id !== request.id);
    }
    return { type: "triggers", triggers: host.triggers, ...(issued ? { issued } : {}) };
  },
};

const checkIns: CheckInsModel = {
  phase: "ready",
  entries: [],
  hidden: 0,
  all: [],
  pending: null,
  failure: null,
  itemNote: null,
  workOnIt: () => undefined,
  learned: [],
  saveLearned: async () => true,
  feedback: async () => true,
  answered: () => undefined,
  create: async () => true,
  runNow: () => undefined,
  setPaused: () => undefined,
  remove: () => undefined,
  refresh: () => undefined,
};
const onOpenTasks = vi.fn();
const noop = () => undefined;
const prepare = vi.hoisted(() => vi.fn(async () => undefined as void));

function Harness({ capable }: { capable: boolean }) {
  const model = useEventTriggers(capable ? client : null, AGENT, prepare);
  const slot = capable
    ? {
        list: <EventTriggerList model={model} />,
        form: (done: () => void) => (
          <EventTriggerForm model={model} agentId={AGENT} onDone={done} onCancel={done} />
        ),
      }
    : undefined;
  return (
    <CheckInsSection
      model={checkIns}
      onManage={noop}
      onOpenTasks={onOpenTasks}
      eventTriggers={slot}
    />
  );
}

const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (mounted.length) await mounted.pop()!();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
async function mount(width: number, triggers: EventTriggerViewWire[] = [], capable = true) {
  host.triggers = triggers;
  host.calls.length = 0;
  host.fail = null;
  host.count = 0;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;overflow:auto;padding:8px;box-sizing:border-box";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  await act(async () => root.render(<Harness capable={capable} />));
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
}
const text = (container: HTMLElement) => container.textContent ?? "";
const noOverflow = (container: HTMLElement) =>
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
const calls = (action: string) => host.calls.filter((call) => call.action === action);
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}
async function openForm() {
  await page.getByRole("button", { name: "New check-in" }).click();
  await page.getByTestId("bot-check-in-trigger-button").click();
  await page.getByText("When something changes", { exact: true }).click();
}
async function choose(buttonTestId: string, label: string) {
  await page.getByTestId(buttonTestId).click();
  await page.getByText(label, { exact: true }).click();
}
async function fillWebhook() {
  await userEvent.fill(page.getByLabelText(EN.fieldName), "Deploy finished");
  await userEvent.fill(
    page.getByLabelText(EN.fieldInstruction),
    "Check the deploy and tell me if it failed.",
  );
  await choose("event-trigger-mode-button", EN.mode_ask);
  await choose("event-trigger-source-button", EN.source_webhook);
  await choose("event-trigger-expiry-button", EN.expiryMany.replace("{{count}}", "7"));
}
const WIDTHS = [1440, 390] as const;

test.each(WIDTHS)(
  "on a capable host the picker opens the editor in place of the Tasks hand-off at %ipx",
  async (width) => {
    const container = await mount(width);
    await openForm();
    await expect.element(page.getByTestId("event-trigger-form")).toBeVisible();
    expect(text(container)).not.toContain("Set up in Tasks");
    expect(onOpenTasks).not.toHaveBeenCalled();
    // The check-in's own Save is not offered; the trigger form has its own.
    expect(text(container)).not.toContain("Save check-in");
    noOverflow(container);
  },
);

test.each(WIDTHS)(
  "an older host (no editor) keeps the hand-off to Tasks and sends nothing at %ipx",
  async (width) => {
    const container = await mount(width, [], false);
    await openForm();
    expect(text(container)).toContain("Set up in Tasks");
    expect(text(container)).not.toContain(EN.fieldName);
    await page.getByRole("button", { name: "Set up in Tasks" }).click();
    expect(onOpenTasks).toHaveBeenCalledOnce();
    expect(host.calls).toHaveLength(0);
    noOverflow(container);
  },
);

test.each(WIDTHS)(
  "nothing is preselected and an incomplete trigger is refused without reaching the host at %ipx",
  async (width) => {
    const container = await mount(width);
    await openForm();
    expect(text(container)).toContain(EN.modePlaceholder);
    expect(text(container)).toContain(EN.sourcePlaceholder);
    expect(text(container)).toContain(EN.expiryPlaceholder);
    await page.getByRole("button", { name: EN.save }).click();
    expect(text(container)).toContain(EN.errName);
    await userEvent.fill(page.getByLabelText(EN.fieldName), "Deploy finished");
    await userEvent.fill(page.getByLabelText(EN.fieldInstruction), "Check it.");
    await page.getByRole("button", { name: EN.save }).click();
    expect(text(container)).toContain(EN.errMode);
    await choose("event-trigger-mode-button", EN.mode_act);
    await page.getByRole("button", { name: EN.save }).click();
    expect(text(container)).toContain(EN.errSource);
    await choose("event-trigger-source-button", EN.source_github);
    // A vendor source has no events chosen for the Owner either.
    for (const event of ["pull_request.opened", "issues.opened", "push"]) {
      const toggle = container.querySelector<HTMLElement>(
        `[data-testid="event-trigger-event-${event}"]`,
      );
      expect(toggle, event).toBeTruthy();
      expect(toggle!.getAttribute("aria-checked")).toBe("false");
    }
    // Only the read on mount; nothing was created.
    expect(host.calls.filter((call) => call.action !== "list")).toEqual([]);
    noOverflow(container);
  },
);

test.each(WIDTHS)(
  "creates a webhook trigger: credentials show once, then never again, at %ipx",
  async (width) => {
    const container = await mount(width);
    await openForm();
    await fillWebhook();
    await page.getByRole("button", { name: EN.save }).click();
    await expect.element(page.getByTestId("event-trigger-issued")).toBeVisible();
    expect(calls("create")).toEqual([
      {
        action: "create",
        agentId: AGENT,
        name: "Deploy finished",
        instruction: "Check the deploy and tell me if it failed.",
        mode: "ask",
        source: { kind: "webhook" },
        expiresInDays: 7,
      },
    ]);
    expect(text(container)).toContain(TOKEN);
    expect(text(container)).toContain(SIGNING);
    expect(text(container)).toContain("/api/schedule-webhooks/receive/");
    // The new trigger is paused and says so.
    expect(text(container)).toContain(EN.statePaused);
    expect(text(container)).toContain(EN.issuedPaused);
    noOverflow(container);
    await page.getByRole("button", { name: EN.issuedDone }).click();
    expect(text(container)).not.toContain(TOKEN);
    expect(text(container)).not.toContain(SIGNING);
    expect(text(container)).not.toContain("/api/schedule-webhooks/receive/");
    expect(container.querySelector('[data-testid="event-trigger-issued"]')).toBeNull();
    // The card has nothing to read the secrets back from.
    expect(text(container)).toContain("Deploy finished");
    expect(text(container)).toContain(EN.noDeliveries);
    expect(calls("list").length).toBeGreaterThanOrEqual(1);
  },
);

test.each(WIDTHS)(
  "the Bot conversation is enrolled before a trigger is created, and a refusal sends nothing at %ipx",
  async (width) => {
    const container = await mount(width);
    prepare.mockRejectedValueOnce(new Error("BOT_SCHEDULE_HOST_UPDATE_REQUIRED"));
    await openForm();
    await fillWebhook();
    await page.getByRole("button", { name: EN.save }).click();
    await settle();
    expect(prepare).toHaveBeenCalledOnce();
    expect(calls("create")).toHaveLength(0);
    expect(text(container)).toContain("BOT_SCHEDULE_HOST_UPDATE_REQUIRED");
    await page.getByRole("button", { name: EN.save }).click();
    await expect.element(page.getByTestId("event-trigger-issued")).toBeVisible();
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(calls("create")).toHaveLength(1);
    noOverflow(container);
  },
);

test.each(WIDTHS)(
  "creates a GitHub trigger: the secret is typed once into a hidden field and never shown, at %ipx",
  async (width) => {
    const container = await mount(width);
    await openForm();
    await userEvent.fill(page.getByLabelText(EN.fieldName), "PR opened");
    await userEvent.fill(page.getByLabelText(EN.fieldInstruction), "Summarize the pull request.");
    await choose("event-trigger-mode-button", EN.mode_act);
    await choose("event-trigger-source-button", EN.source_github);
    const secretInput = container.querySelector<HTMLInputElement>(
      `input[aria-label="${EN.fieldSecret}"]`,
    );
    expect(secretInput?.type).toBe("password");
    await userEvent.fill(page.getByLabelText(EN.fieldSecret), VENDOR_SECRET);
    await page.getByTestId("event-trigger-event-pull_request.opened").click();
    await userEvent.fill(page.getByLabelText(EN.filter_repo), "acme/app");
    await choose("event-trigger-expiry-button", EN.expiryMany.replace("{{count}}", "14"));
    await page.getByRole("button", { name: EN.save }).click();
    await expect.element(page.getByTestId("event-trigger-issued")).toBeVisible();
    const [sent] = calls("create") as Array<Extract<EventTriggersRequest, { action: "create" }>>;
    expect(sent!.source).toEqual({
      kind: "vendor",
      provider: "github",
      secret: VENDOR_SECRET,
      events: ["pull_request.opened"],
      filters: { repo: "acme/app" },
      // A pull request event starts at repository members.
      senders: { associations: ["OWNER", "MEMBER", "COLLABORATOR"] },
    });
    expect(sent!.mode).toBe("act");
    expect(text(container)).toContain(EN.audienceMembers);
    // The vendor secret is not on the page, in the one-time block or in the card.
    expect(container.innerHTML).not.toContain(VENDOR_SECRET);
    expect(text(container)).toContain(EN.issuedVendorNote);
    expect(text(container)).not.toContain(EN.issuedToken);
    expect(text(container)).toContain("GitHub: pull_request.opened");
    await page.getByRole("button", { name: EN.issuedDone }).click();
    expect(container.innerHTML).not.toContain(VENDOR_SECRET);
    noOverflow(container);
  },
);

test.each(WIDTHS)(
  "lists only this Bot's triggers; turn on, pause, edit and delete go to the host at %ipx",
  async (width) => {
    const container = await mount(width, [
      view(),
      view({ id: "t-other", agentId: OTHER_AGENT, name: "Someone else's" }),
    ]);
    await settle();
    expect(text(container)).toContain("Deploy finished");
    expect(text(container)).not.toContain("Someone else's");
    await page.getByRole("button", { name: EN.turnOn }).click();
    await expect.element(page.getByRole("button", { name: EN.pause })).toBeVisible();
    expect(calls("set_enabled")).toEqual([
      { action: "set_enabled", id: "t-existing", enabled: true },
    ]);
    await page.getByRole("button", { name: EN.pause }).click();
    await expect.element(page.getByRole("button", { name: EN.turnOn })).toBeVisible();
    expect(calls("set_enabled")[1]).toEqual({
      action: "set_enabled",
      id: "t-existing",
      enabled: false,
    });
    // Edit: only the changed field is sent, and the source stays as it was created.
    await page.getByRole("button", { name: EN.edit }).click();
    await userEvent.fill(page.getByLabelText(EN.fieldInstruction), "Check the deploy twice.");
    await page.getByRole("button", { name: EN.saveChanges }).click();
    await settle();
    expect(calls("update")).toEqual([
      { action: "update", id: "t-existing", instruction: "Check the deploy twice." },
    ]);
    expect(text(container)).toContain("Check the deploy twice.");
    // Delete asks first.
    await page.getByRole("button", { name: EN.remove, exact: true }).click();
    expect(calls("delete")).toHaveLength(0);
    await page.getByRole("button", { name: EN.removeYes }).click();
    await settle();
    expect(calls("delete")).toEqual([{ action: "delete", id: "t-existing" }]);
    expect(text(container)).toContain(EN.empty);
    noOverflow(container);
  },
);

test.each(WIDTHS)(
  "rotating a webhook shows the new credentials once and replacing a vendor secret asks for it at %ipx",
  async (width) => {
    const container = await mount(width, [
      view({ state: "on" }),
      view({
        id: "t-vendor",
        name: "Sentry errors",
        mode: "act",
        source: {
          kind: "vendor",
          provider: "sentry",
          events: ["issue.created"],
          filters: { project: "web" },
          hasSecret: true,
        },
      }),
    ]);
    await settle();
    await page.getByRole("button", { name: EN.rotate }).click();
    await expect.element(page.getByTestId("event-trigger-issued")).toBeVisible();
    expect(text(container)).toContain(TOKEN);
    await page.getByRole("button", { name: EN.issuedDone }).click();
    expect(text(container)).not.toContain(TOKEN);
    await page.getByRole("button", { name: EN.replaceSecret }).click();
    const input = container.querySelector<HTMLInputElement>(`input[aria-label="${EN.secretNew}"]`);
    expect(input?.type).toBe("password");
    await userEvent.fill(page.getByLabelText(EN.secretNew), VENDOR_SECRET);
    await page.getByRole("button", { name: EN.secretSave }).click();
    await settle();
    expect(calls("set_secret")).toEqual([
      { action: "set_secret", id: "t-vendor", secret: VENDOR_SECRET },
    ]);
    expect(container.innerHTML).not.toContain(VENDOR_SECRET);
    noOverflow(container);
  },
);

test.each(WIDTHS)(
  "a task changed outside the editor needs a review before it can be turned on at %ipx",
  async (width) => {
    const container = await mount(width, [view({ state: "review" })]);
    await settle();
    expect(text(container)).toContain(EN.stateReview);
    expect(text(container)).toContain(EN.reviewNote);
    expect(container.textContent).not.toContain(EN.turnOn);
    await page.getByRole("button", { name: EN.review }).click();
    await settle();
    expect(calls("update")).toEqual([{ action: "update", id: "t-existing" }]);
    expect(text(container)).toContain(EN.stateOn);
    noOverflow(container);
  },
);

test.each(WIDTHS)(
  "a host refusal is shown as fixed text and a code, never as the host's own words at %ipx",
  async (width) => {
    const container = await mount(width, [view()]);
    await settle();
    host.fail = "EVENT_TRIGGER_REVIEW_REQUIRED";
    await page.getByRole("button", { name: EN.turnOn }).click();
    await settle();
    expect(text(container)).toContain(EN.failReview);
    host.fail = "token lyre_wh_leaked and some other words";
    await page.getByRole("button", { name: EN.turnOn }).click();
    await settle();
    expect(text(container)).toContain("EVENT_TRIGGER_UNAVAILABLE");
    expect(text(container)).not.toContain("lyre_wh_leaked");
    noOverflow(container);
  },
);

test.each(WIDTHS)(
  "an expired trigger says so and shows no Turn on promise at %ipx",
  async (width) => {
    const container = await mount(width, [view({ state: "expired" })]);
    await settle();
    expect(text(container)).toContain(EN.stateExpired);
    expect(text(container)).toContain("Expired");
    expect(text(container)).not.toContain(EN.turnOn);
    expect(text(container)).toContain(EN.edit);
    noOverflow(container);
  },
);

test.each(WIDTHS)(
  "a trigger nobody was chosen for asks for a choice before it can run at %ipx",
  async (width) => {
    const container = await mount(width, [
      view({
        state: "review",
        source: {
          kind: "vendor",
          provider: "github",
          events: ["issues.opened"],
          filters: {},
          hasSecret: true,
        },
      }),
    ]);
    await settle();
    expect(text(container)).toContain(EN.sendersMissing);
    expect(text(container)).not.toContain(EN.review);
    await page.getByRole("button", { name: EN.chooseSenders }).click();
    await page.getByRole("button", { name: EN.saveChanges }).click();
    expect(text(container)).toContain(EN.errSenders);
    expect(calls("update")).toHaveLength(0);
    await choose("event-trigger-audience-button", EN.audienceSpecific);
    await userEvent.fill(page.getByLabelText(EN.fieldPeopleGithub), "@octo, dev");
    await page.getByRole("button", { name: EN.saveChanges }).click();
    await settle();
    expect(calls("update")).toEqual([
      { action: "update", id: "t-existing", senders: { users: ["octo", "dev"] } },
    ]);
    noOverflow(container);
  },
);
