vi.mock("lucide-react-native", async () => await import("lucide-react"));
// The browser prebundle of @floating-ui/react-native can hold a second React copy; the run-on
// gating check only needs the label, so keep this test on a plain element.
vi.mock("@/components/ui/select-field", async (importOriginal) => {
  const React = await import("react");
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    SelectField: ({ label, value }: { label?: string; value?: string }) =>
      React.createElement("div", null, `${label ?? ""}:${value ?? ""}`),
  };
});
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BotsResponsibilitiesPanel, type BotsResponsibilitiesPanelProps } from "./panel";
import {
  fixture,
  record,
  selection,
  nextWakeAt,
  expiresAt,
  control,
  snapshotResult,
} from "./test-fixture";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { responsibilityIntentDigest } from "./draft";
import type { BotResponsibilitiesRequest } from "@getpaseo/protocol/bot-responsibilities";

const appearance = vi.hoisted(() => ({ mode: "light", compact: false }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: appearance.compact ? "xs" : "lg" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) =>
      key.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => values[name] ?? name),
  }),
}));

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
  vi.unstubAllGlobals();
});
async function mount(f = fixture(), changes: Partial<BotsResponsibilitiesPanelProps> = {}) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  container.style.padding = "12px";
  container.style.width = "100%";
  container.style.boxSizing = "border-box";
  document.body.append(container);
  const root = createRoot(container);
  let props: BotsResponsibilitiesPanelProps = {
    target: selection,
    labels: { computer: "Selected test computer", conversation: "Exact existing conversation" },
    ports: f.ports,
    online: true,
    supported: true,
    sourcesSupported: true,
    active: true,
    onClose: vi.fn(),
    ...changes,
  };
  let parentActive = true;
  const render = async (
    patch: Partial<BotsResponsibilitiesPanelProps> = {},
    parent = parentActive,
  ) => {
    props = { ...props, ...patch };
    parentActive = parent;
    await act(async () =>
      renderSettled(
        root,
        <RetainedPanelActivity active={parentActive}>
          <BotsResponsibilitiesPanel {...props} />
        </RetainedPanelActivity>,
      ),
    );
  };
  await render();
  cleanups.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return { container, render, root };
}
// Limits, budget and source cadence sit behind the collapsed "Limits and sources" disclosure.
async function openLimits() {
  await page.getByRole("button", { name: "Limits and sources", exact: true }).click();
}
async function fillForm() {
  await page
    .getByRole("textbox", { name: "Responsibility name", exact: true })
    .fill("Review priority messages");
  await page
    .getByRole("textbox", { name: "Outcome to keep on track", exact: true })
    .fill("Keep reviewed sources on track");
  await page
    .getByRole("textbox", { name: "When to send an update", exact: true })
    .fill("Meaningful changes and required decisions");
  await page.getByRole("textbox", { name: "Next check", exact: true }).fill(nextWakeAt);
  await openLimits();
  await page.getByRole("textbox", { name: "Budget expiry", exact: true }).fill(expiresAt);
}

test("project task summary shows canonical status without mutation controls and clears revoked details", async () => {
  const f = fixture([record({ status: "working", progress: "Checking reviewed sources" })]);
  const mounted = await mount(f, { summary: true });
  await expect.element(page.getByText("Review priority messages", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Checking reviewed sources", { exact: true })).toBeVisible();
  expect(mounted.container.textContent).not.toContain("New responsibility");
  expect(mounted.container.textContent).not.toContain("Pause");
  expect(
    f.execute.mock.calls.every(
      ([request]) => request.action === "snapshot" || request.action === "control_snapshot",
    ),
  ).toBe(true);
  f.setCurrent(false);
  await mounted.render();
  await expect.element(page.getByText("Task access unavailable", { exact: true })).toBeVisible();
  expect(mounted.container.textContent).not.toContain("Checking reviewed sources");
  expect(mounted.container.textContent).not.toContain("Review priority messages");
});

test("a restricted waiting task does not fabricate a schedule or expose private details", async () => {
  const saved = record({ name: "PRIVATE_TASK_NAME" });
  const f = fixture();
  f.execute.mockImplementation(async (input) => {
    if (input.action !== "control_snapshot") throw new Error("Unexpected private inspection");
    return {
      type: "controls",
      controls: [control(saved, "BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE")],
      nextRequestId: "1",
    };
  });
  const mounted = await mount(f, { summary: true });
  await expect.element(page.getByText("Active tasks · 1", { exact: true })).toBeVisible();
  expect(mounted.container.textContent).not.toContain("Scheduled");
  expect(mounted.container.textContent).not.toContain(saved.name);
  await expect.element(page.getByText("Task details unavailable", { exact: true })).toBeVisible();
});

test("hides the Cloud run placement when the host cannot run it", async () => {
  const f = fixture();
  const mounted = await mount(f);
  expect(mounted.container.textContent).not.toContain("scheduleRunOn.runOn");
  await mounted.render({ runOnSupported: true });
  expect(mounted.container.textContent).toContain("scheduleRunOn.runOn");
});

test("reviews the visible source-change cadence and saves only after the explicit rule review", async () => {
  const policy = {
    mode: "scheduled-source-change" as const,
    comparisonVersion: 1 as const,
    everyMs: 300_000,
    maxUnchangedEveryMs: 3_600_000,
    maxCheckMs: 60_000,
  };
  const f = fixture([record({ sourceRule: policy })]);
  f.ports.sourceRulesSupported = () => true;
  const { container } = await mount(f, { sourceRulesSupported: true });
  await page.getByRole("button", { name: "Edit Review priority messages", exact: true }).click();
  await openLimits();
  await page.getByRole("textbox", { name: "Check interval (minutes)", exact: true }).fill("2");
  await page
    .getByRole("textbox", { name: "Maximum unchanged interval (minutes)", exact: true })
    .fill("10");
  await page
    .getByRole("textbox", { name: "Source collection deadline (seconds)", exact: true })
    .fill("20");
  await page.getByRole("button", { name: "Review responsibility", exact: true }).click();
  expect(container.textContent).toContain("Scheduled source snapshots");
  expect(container.textContent).toContain("First baseline and unchanged results stay quiet");
  expect(f.execute.mock.calls.some(([request]) => request.action === "edit")).toBe(false);
  await page.getByRole("button", { name: "Save responsibility", exact: true }).click();
  expect(f.execute.mock.calls.find(([request]) => request.action === "edit")![0]).toMatchObject({
    action: "edit",
    sourceRule: { ...policy, everyMs: 120_000, maxUnchangedEveryMs: 600_000, maxCheckMs: 20_000 },
  });
});

test("an unsupported computer retains a saved rule and cannot submit its policy as a generic edit", async () => {
  const f = fixture([
    record({
      sourceRule: {
        mode: "scheduled-source-change",
        comparisonVersion: 1,
        everyMs: 300_000,
        maxUnchangedEveryMs: 3_600_000,
        maxCheckMs: 60_000,
      },
    }),
  ]);
  const { container } = await mount(f, { sourceRulesSupported: false });
  await page.getByRole("button", { name: "Edit Review priority messages", exact: true }).click();
  expect(container.textContent).toContain("Saved rules and drafts are retained");
  await page.getByRole("button", { name: "Review responsibility", exact: true }).click();
  expect(container.textContent).toContain("Your draft is retained");
  expect(f.execute.mock.calls.some(([request]) => request.action === "edit")).toBe(false);
});

test("the mounted policy editor follows current capability ports without losing its draft", async () => {
  const policy = {
    mode: "scheduled-source-change" as const,
    comparisonVersion: 1 as const,
    everyMs: 300_000,
    maxUnchangedEveryMs: 3_600_000,
    maxCheckMs: 60_000,
  };
  const f = fixture([record({ sourceRule: policy })]);
  const mounted = await mount(f, {
    ports: { ...f.ports, sourceRulesSupported: () => true },
    sourceRulesSupported: true,
  });
  await page.getByRole("button", { name: "Edit Review priority messages", exact: true }).click();
  await openLimits();
  await page.getByRole("textbox", { name: "Check interval (minutes)", exact: true }).fill("2");
  await mounted.render({
    ports: { ...f.ports, sourceRulesSupported: () => false },
    sourceRulesSupported: false,
  });
  await page.getByRole("button", { name: "Review responsibility", exact: true }).click();
  expect(mounted.container.textContent).toContain("Your draft is retained");
  expect(f.execute.mock.calls.some(([request]) => request.action === "edit")).toBe(false);
  await mounted.render({
    ports: { ...f.ports, sourceRulesSupported: () => true },
    sourceRulesSupported: true,
  });
  await expect
    .element(page.getByRole("textbox", { name: "Check interval (minutes)", exact: true }))
    .toHaveValue("2");
  await page.getByRole("button", { name: "Review responsibility", exact: true }).click();
  expect(mounted.container.textContent).toContain("Scheduled source snapshots");
  expect(f.execute.mock.calls.some(([request]) => request.action === "edit")).toBe(false);
});

test("reviews exact computer/model/budget then saves without replacing the conversation", async () => {
  const f = fixture();
  const { container } = await mount(f);
  await fillForm();
  await page.getByRole("button", { name: "Review responsibility", exact: true }).click();
  expect(container.textContent).toContain("Selected test computer · claude / test-model");
  expect(container.textContent).toContain(
    "No connected source operations are authorized by this responsibility",
  );
  expect(f.execute.mock.calls.some(([input]) => input.action === "create")).toBe(false);
  await page.getByRole("button", { name: "Save responsibility", exact: true }).click();
  await expect.element(page.getByText("Responsibility saved", { exact: true })).toBeVisible();
  const created = f.execute.mock.calls.find(([input]) => input.action === "create")![0];
  expect(created).toMatchObject({
    requestId: "1",
    target: {
      agentId: selection.agentId,
      workspaceId: selection.workspaceId,
      serverId: selection.serverId,
    },
    expectedProvider: "claude",
    expectedModel: "test-model",
  });
  await page.getByRole("button", { name: "Task options", exact: true }).click();
  await page.getByRole("menuitem", { name: "Open full workspace", exact: true }).click();
  expect(f.ports.openConversation).toHaveBeenCalledWith(selection);
});

test("reopens an uncertain save with the same persisted request and no duplicate creation", async () => {
  const f = fixture();
  let created = false;
  f.execute.mockImplementation(async (input) => {
    if (input.action === "create") {
      created = true;
      throw new Error("lost after commit");
    }
    if (input.action === "recover")
      return { type: "recovery", status: "committed", record: record(), nextRequestId: "2" };
    return snapshotResult(input, created ? [record()] : [], created ? "2" : "1")!;
  });
  const mounted = await mount(f);
  await fillForm();
  await page.getByRole("button", { name: "Review responsibility", exact: true }).click();
  await page.getByRole("button", { name: "Save responsibility", exact: true }).click();
  await expect
    .element(page.getByText("Inspect the original request", { exact: true }))
    .toBeVisible();
  await vi.waitFor(() => {
    expect(f.execute.mock.calls.filter(([input]) => input.action === "create")).toHaveLength(1);
  });
  const original = JSON.parse([...f.values.values()][0]).pending;
  await mounted.render({ target: null });
  await mounted.render({ target: selection });
  await expect.element(page.getByText("Original request confirmed", { exact: true })).toBeVisible();
  expect(f.execute.mock.calls.filter(([input]) => input.action === "create")).toHaveLength(1);
  expect(f.execute.mock.calls.find(([input]) => input.action === "recover")![0]).toMatchObject({
    requestId: original.request.requestId,
    expectedDigest: original.digest,
  });
});

test("retains current drafts through offline/hidden states and same-route reopen", async () => {
  const f = fixture();
  const mounted = await mount(f);
  const input = page.getByRole("textbox", { name: "Responsibility name", exact: true });
  await input.fill("Unsaved draft survives");
  await mounted.render({}, false);
  const requests = f.execute.mock.calls.length;
  await mounted.render({ online: false }, true);
  expect(f.execute).toHaveBeenCalledTimes(requests);
  await expect
    .element(
      page.getByText(
        "Selected test computer is offline. Reconnect it to inspect current progress or change future checks.",
        { exact: true },
      ),
    )
    .toBeVisible();
  await mounted.render({ online: true });
  await expect.element(input).toHaveValue("Unsaved draft survives");
});

test("rejects a confirmation from an older same-route visibility/authority generation", async () => {
  const f = fixture();
  let finish!: (value: boolean) => void;
  f.ports.confirm = vi.fn(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
  );
  const mounted = await mount(f);
  await fillForm();
  await page.getByRole("button", { name: "Review responsibility", exact: true }).click();
  await page.getByRole("button", { name: "Save responsibility", exact: true }).click();
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  f.setCurrent(false);
  f.changeAuthority();
  await mounted.render({ active: false });
  f.setCurrent(true);
  await mounted.render({ active: true });
  await act(async () => finish(true));
  expect(f.execute.mock.calls.some(([input]) => input.action === "create")).toBe(false);
  await expect
    .element(page.getByRole("textbox", { name: "Responsibility name", exact: true }))
    .toHaveValue("Review priority messages");
});

test("ignores a late reply after switching canonical conversation on the same route", async () => {
  const a = fixture();
  let finish!: (value: Awaited<ReturnType<typeof a.ports.execute>>) => void;
  a.execute.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const mounted = await mount(a);
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  a.setCurrent(false);
  const b = fixture();
  await mounted.render({
    target: { ...selection, agentId: "2d3c3d85-fcf2-4e67-a571-d00c4390bc30" },
    ports: b.ports,
    labels: { computer: "Other computer", conversation: "Other conversation" },
  });
  await act(async () =>
    finish({
      type: "controls",
      controls: [control(record({ id: "PRIVATE_OLD_RESULT" }))],
      nextRequestId: "1",
    }),
  );
  await expect.element(page.getByText("Other conversation", { exact: true })).toBeVisible();
  expect(mounted.container.textContent).not.toContain("PRIVATE_OLD_RESULT");
});

test("older or unsupported computers receive no responsibility or source RPC", async () => {
  const f = fixture();
  await mount(f, { supported: false, sourcesSupported: false });
  await expect
    .element(
      page.getByText(
        "Update Amble on this device and computer for responsibility support. Existing conversations, tools and schedules remain available.",
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(f.execute).not.toHaveBeenCalled();
  expect(f.connections).not.toHaveBeenCalled();
});

test("edits reviewed scope then pauses, resumes and completes through distinct host mutations", async () => {
  let current = record();
  let sequence = 1;
  const f = fixture([current]);
  f.execute.mockImplementation(async (input) => {
    if (input.action === "snapshot" || input.action === "control_snapshot")
      return snapshotResult(input, [current], String(sequence))!;
    if (input.action === "recover")
      return {
        type: "recovery",
        record: null,
        status: "not_found",
        nextRequestId: String(sequence),
      };
    if (input.action === "create") throw new Error("unexpected create");
    expect(input.id).toBe(current.id);
    expect(input.expectedRevision).toBe(current.revision);
    if (input.action === "edit")
      current = {
        ...current,
        name: input.name,
        objective: input.objective,
        updateCriteria: input.updateCriteria,
        sourceCeiling: input.sourceCeiling,
        budget: input.budget,
        nextWakeAt: input.nextWakeAt ?? current.nextWakeAt,
      };
    if (input.action === "pause")
      current = { ...current, desiredState: "paused", status: "paused", nextWakeAt: null };
    if (input.action === "resume")
      current = {
        ...current,
        desiredState: "active",
        status: "waiting",
        nextWakeAt: input.nextWakeAt,
      };
    if (input.action === "complete")
      current = { ...current, desiredState: "complete", status: "complete", nextWakeAt: null };
    current = { ...current, revision: current.revision + 1 };
    sequence++;
    return { type: "responsibility", record: current, nextRequestId: String(sequence) };
  });
  await mount(f);
  await page.getByRole("button", { name: "Edit Review priority messages", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Responsibility name", exact: true })
    .fill("Reviewed edited responsibility");
  await page.getByRole("button", { name: "Review responsibility", exact: true }).click();
  await page.getByRole("button", { name: "Save responsibility", exact: true }).click();
  await expect
    .element(page.getByText("Reviewed edited responsibility", { exact: true }))
    .toBeVisible();
  await page
    .getByRole("button", { name: /^Task actions:/ })
    .last()
    .click();
  await page.getByRole("menuitem", { name: "Pause responsibility", exact: true }).click();
  await expect.element(page.getByText("Paused", { exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Next check for resume", exact: true }).fill(nextWakeAt);
  await page
    .getByRole("button", { name: /^Task actions:/ })
    .last()
    .click();
  await page.getByRole("menuitem", { name: "Resume responsibility", exact: true }).click();
  await expect.element(page.getByText("Waiting", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: /^Task actions:/ })
    .last()
    .click();
  await page.getByRole("menuitem", { name: "Complete responsibility", exact: true }).click();
  await expect.element(page.getByText("Complete", { exact: true })).toBeVisible();
  expect(
    f.execute.mock.calls
      .filter(([input]) => !["snapshot", "control_snapshot"].includes(input.action))
      .map(([input]) => input.action),
  ).toEqual(["edit", "pause", "resume", "complete"]);
});

test("shows restricted controls beside valid private details without exposing revoked content", async () => {
  const denied = record({
    id: "restricted-id",
    name: "PRIVATE_REVOKED_TITLE",
    objective: "PRIVATE_REVOKED_OBJECTIVE",
  });
  const valid = record({
    id: "valid-id",
    name: "Valid separate responsibility",
    desiredState: "paused",
    status: "paused",
  });
  const f = fixture();
  f.execute.mockImplementation(async (input) => {
    if (input.action === "control_snapshot")
      return {
        type: "controls",
        controls: [control(denied, "BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE"), control(valid)],
        nextRequestId: "1",
      };
    if (input.action === "pause")
      return {
        type: "control_receipt",
        requestId: input.requestId,
        digest: responsibilityIntentDigest(input),
        status: "committed",
        control: control(
          { ...denied, revision: 2, desiredState: "paused", status: "working" },
          "BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
        ),
        nextRequestId: "2",
      };
    return snapshotResult(input, [valid])!;
  });
  const mounted = await mount(f);
  await expect.element(page.getByText(valid.name, { exact: true })).toBeVisible();
  expect(mounted.container.textContent).not.toContain(denied.name);
  expect(mounted.container.textContent).not.toContain(denied.objective);
  const restricted = mounted.container.querySelector(
    '[data-testid="bot-responsibility-restricted-restricted-id"]',
  )!;
  expect(restricted.textContent).toContain(denied.id);
  expect(restricted.querySelectorAll('[role="button"]')).toHaveLength(1);
  expect(restricted.textContent).not.toMatch(
    /Review & edit|Resume responsibility|Stop this exact run/,
  );
  expect(
    f.execute.mock.calls.filter(([input]) => input.action === "snapshot").map(([input]) => input),
  ).toEqual([{ action: "snapshot", target: valid.target, recordId: valid.id }]);
  await page.getByRole("button", { name: "Task actions: restricted-id", exact: true }).click();
  await page.getByRole("menuitem", { name: "Pause responsibility", exact: true }).click();
  await expect
    .element(
      page.getByText("Control decision confirmed; private details remain unavailable", {
        exact: true,
      }),
    )
    .toBeVisible();
  expect(restricted.textContent).toContain("Working");
  expect(restricted.textContent).toContain("Requested state: Paused");
  expect(restricted.textContent).not.toContain("stopped");
  expect(mounted.container.textContent).toContain(valid.name);
});

test("reopens a restricted unknown control, keeps prepared cleanup unresolved, and never retries automatically", async () => {
  const privateRecord = record({
    id: "restricted-id",
    name: "PRIVATE_TITLE",
    progress: "PRIVATE_PROGRESS",
  });
  const f = fixture();
  let original!: Extract<BotResponsibilitiesRequest, { action: "pause" }>;
  let committed = false;
  f.execute.mockImplementation(async (input) => {
    if (input.action === "control_snapshot")
      return {
        type: "controls",
        controls: [control(privateRecord, "BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE")],
        nextRequestId: "1",
      };
    if (input.action === "pause") {
      original = input;
      throw new Error("Lost control reply");
    }
    if (input.action === "recover")
      return {
        type: "control_receipt",
        requestId: original.requestId,
        digest: responsibilityIntentDigest(original),
        status: committed ? "committed" : "prepared",
        control: control(
          { ...privateRecord, revision: 2, desiredState: "paused", status: "working" },
          "BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
        ),
        nextRequestId: "2",
      };
    throw new Error("Unexpected private read");
  });
  const mounted = await mount(f);
  await page
    .getByRole("button", { name: /^Task actions:/ })
    .last()
    .click();
  await page.getByRole("menuitem", { name: "Pause responsibility", exact: true }).click();
  await expect
    .element(page.getByText("Inspect the original request", { exact: true }))
    .toBeVisible();
  await vi.waitFor(() =>
    expect(f.execute.mock.calls.filter(([input]) => input.action === "pause")).toHaveLength(1),
  );
  const pending = JSON.parse([...f.values.values()][0]!).pending;
  await mounted.render({ target: null });
  await mounted.render({ target: selection });
  await expect
    .element(page.getByRole("button", { name: "Retry exact request", exact: true }))
    .toBeVisible();
  expect(JSON.parse([...f.values.values()][0]!).pending).toEqual(pending);
  expect(f.execute.mock.calls.filter(([input]) => input.action === "pause")).toHaveLength(1);
  expect(f.execute.mock.calls.find(([input]) => input.action === "recover")![0]).toMatchObject({
    requestId: pending.request.requestId,
    expectedDigest: pending.digest,
  });
  expect(mounted.container.textContent).not.toContain(privateRecord.name);
  expect(mounted.container.textContent).not.toContain(privateRecord.progress);
  expect(mounted.container.textContent).toContain("current-run cleanup are not confirmed");
  committed = true;
  await page.getByRole("button", { name: "Inspect original request", exact: true }).click();
  await expect
    .element(
      page.getByText("Original control decision confirmed; private details remain unavailable", {
        exact: true,
      }),
    )
    .toBeVisible();
  await vi.waitFor(() => expect(JSON.parse([...f.values.values()][0]!).pending).toBeNull());
  expect(mounted.container.textContent).toContain("Working");
});

test("hides a retained edit draft after private revocation and restores it only after a fresh admitted private read", async () => {
  const saved = record({ name: "PRIVATE_SAVED_NAME" });
  const f = fixture();
  let allowed = true;
  f.execute.mockImplementation(async (input) => {
    if (input.action === "control_snapshot")
      return {
        type: "controls",
        controls: [control(saved, allowed ? null : "BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE")],
        nextRequestId: "1",
      };
    if (allowed) return snapshotResult(input, [saved])!;
    throw new Error("Unexpected revoked private read");
  });
  const mounted = await mount(f);
  await page.getByRole("button", { name: "Edit PRIVATE_SAVED_NAME", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Responsibility name", exact: true })
    .fill("PRIVATE_UNSAVED_NAME");
  await vi.waitFor(() =>
    expect([...f.values.values()].some((value) => value.includes("PRIVATE_UNSAVED_NAME"))).toBe(
      true,
    ),
  );
  allowed = false;
  await page.getByRole("button", { name: "Refresh tasks", exact: true }).click();
  await expect
    .element(
      page.getByText(
        "Your edit draft is retained on this device. Private details must be available before editing resumes.",
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(mounted.container.textContent).not.toContain("PRIVATE_UNSAVED_NAME");
  expect(mounted.container.textContent).not.toContain(saved.name);
  expect(mounted.container.querySelector('[aria-label="Responsibility name"]')).toBeNull();
  allowed = true;
  await page.getByRole("button", { name: "Refresh tasks", exact: true }).click();
  await expect
    .element(page.getByRole("textbox", { name: "Responsibility name", exact: true }))
    .toHaveValue("PRIVATE_UNSAVED_NAME");
});

test("discards a held minimal directory after current admin access is revoked", async () => {
  const f = fixture();
  let finish!: (value: Awaited<ReturnType<typeof f.ports.execute>>) => void;
  f.execute.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const mounted = await mount(f);
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  f.setCurrent(false);
  f.changeAuthority();
  await mounted.render();
  await act(async () =>
    finish({
      type: "controls",
      controls: [
        control(record({ id: "REVOKED_DIRECTORY_ID" }), "BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE"),
      ],
      nextRequestId: "1",
    }),
  );
  expect(mounted.container.textContent).not.toContain("REVOKED_DIRECTORY_ID");
  expect(mounted.container.querySelector('[aria-label="Responsibility name"]')).toBeNull();
  expect(f.execute).toHaveBeenCalledTimes(1);
});

test.each([
  [1280, "light"],
  [390, "dark"],
  [320, "dark"],
] as const)(
  "keeps status/recovery and full workspace reachable at %ipx in %s",
  async (width, mode) => {
    appearance.mode = mode;
    appearance.compact = width < 720;
    await page.viewport(width, 1100);
    const running = record({
      name: "A long responsibility for the exact reviewed account and selected computer",
      status: "recovery_required",
      progress: "Source check interrupted; inspect the original source action",
      lastSuccessfulCoverage: {
        complete: true,
        checkedAt: "2026-10-19T10:00:00Z",
        cursor: "prior-coverage",
        evidence: ["Previous verified check"],
      },
      lastReport: {
        kind: "unknown",
        summary: "Outcome unknown; previous successful coverage retained",
        progress: "Inspect before another request",
        coverage: {
          complete: false,
          checkedAt: "2026-10-20T10:00:00Z",
          cursor: null,
          evidence: [],
        },
      },
      activeWake: {
        id: "wake",
        revision: 1,
        scheduleId: "schedule-one",
        runId: "exact-run",
        phase: "admitted",
      },
    });
    const f = fixture([running]);
    const { container } = await mount(f);
    await expect
      .element(
        page.getByText("Recovery required", {
          exact: true,
        }),
      )
      .toBeVisible();
    await page
      .getByRole("button", { name: /^Task actions:/ })
      .last()
      .click();
    await page.getByRole("menuitem", { name: "Stop this exact run", exact: true }).click();
    expect(f.ports.exactStop).toHaveBeenCalledWith(selection, running);
    await page.getByRole("button", { name: "Task options", exact: true }).click();
    await page.getByRole("menuitem", { name: "Connections & approvals", exact: true }).click();
    expect(f.ports.openConnections).toHaveBeenCalledWith(selection);
    await page.getByRole("button", { name: "Task options", exact: true }).click();
    await page.getByRole("menuitem", { name: "Advanced schedules", exact: true }).click();
    expect(f.ports.openSchedules).toHaveBeenCalledWith(selection);
    expect(container.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../../../../../output/bot-tasks-redesign-20261107/responsibilities-${width}-${mode}.png`,
      element: container,
    });
  },
);

// Use the same settled presentation as the shared menu browser suite.
function renderSettled(root: Root, node: React.ReactNode) {
  root.render(
    <>
      <ReducedMotionConfig mode={ReduceMotion.Always} />
      {node}
    </>,
  );
}
