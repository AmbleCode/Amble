import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  BotKnowledgeCleanupPreview,
  BotKnowledgeSnapshot,
  BotSpecialistMemory,
} from "@getpaseo/protocol/bot-knowledge";
import { BotsKnowledgeCleanup } from "./cleanup";
import { MemoryConflict, MemoryConsent } from "./memory-notices";
import type { BotsKnowledgeModel } from "./model";
import type { BotsKnowledgePanelPorts } from "./panel";

vi.mock("react-i18next", () => {
  // One stable translator that answers with the key, so assertions never depend on copy.
  const translation = { t: (key: string) => key };
  return {
    useTranslation: () => translation,
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
vi.mock("./export", () => ({ exportBotsKnowledge: vi.fn(async () => undefined) }));

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  vi.unstubAllGlobals();
});

async function mount(node: React.ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(900, 900);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = (next: React.ReactNode) =>
    act(async () =>
      root.render(
        <>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          {next}
        </>,
      ),
    );
  await render(node);
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return { container, render };
}

const memory = (patch: Partial<BotSpecialistMemory> = {}) =>
  ({
    id: "m1",
    title: "Tone",
    text: "Keep it plain.",
    revision: 3,
    enabled: true,
    deleted: false,
    origin: { method: "manual", agentId: "agent", createdAt: 1, dotId: "writer" },
    updatedAt: 1,
    ...patch,
  }) as unknown as BotSpecialistMemory;

const target = { serverId: "host", agentId: "agent" } as Parameters<
  typeof BotsKnowledgeCleanup
>[0]["target"];

function preview(rows: BotSpecialistMemory[]): BotKnowledgeCleanupPreview {
  return {
    generation: 7,
    digest: "a".repeat(64),
    memories: rows,
    proposals: [],
    captures: [],
    retainedPending: 2,
    retainedUnappliedSkills: 1,
  } as BotKnowledgeCleanupPreview;
}

function harness(result: BotKnowledgeCleanupPreview, answer: boolean) {
  const execute = vi.fn(async (request: { action: string }) =>
    request.action === "preview_cleanup"
      ? { type: "cleanup-preview", preview: result }
      : { type: "cleanup-receipt" },
  );
  const confirm = vi.fn(async () => answer);
  const notify = vi.fn();
  return {
    execute,
    confirm,
    notify,
    props: {
      target,
      model: { execute } as unknown as BotsKnowledgeModel,
      ports: { confirm } as unknown as BotsKnowledgePanelPorts,
      disabled: false,
      notify,
    },
  };
}

test("cleanup previews the exact records first and removes only after a confirmation", async () => {
  const declined = harness(preview([memory({ deleted: true })]), false);
  await mount(<BotsKnowledgeCleanup {...declined.props} />);
  await page.getByTestId("bot-record-storage-toggle").click();
  await page.getByText("Review closed-record cleanup").click();
  expect(declined.execute).toHaveBeenCalledWith({ action: "preview_cleanup", agentId: "agent" });
  // Told apart by kind, title and date, never by ids.
  await expect.element(page.getByText(/(Deleted memory|cleanupMemory) · Tone/)).toBeVisible();
  expect(document.body.textContent).not.toContain("m1");
  await page.getByText("Remove reviewed closed records").click();
  await vi.waitFor(() => expect(declined.confirm).toHaveBeenCalledTimes(1));
  // Declined: no removal request is sent.
  expect(declined.execute).toHaveBeenCalledTimes(1);
  await cleanup?.();

  const accepted = harness(preview([memory({ deleted: true })]), true);
  await mount(<BotsKnowledgeCleanup {...accepted.props} />);
  await page.getByTestId("bot-record-storage-toggle").click();
  await page.getByText("Review closed-record cleanup").click();
  await page.getByText("Remove reviewed closed records").click();
  await vi.waitFor(() =>
    expect(accepted.execute).toHaveBeenLastCalledWith({
      action: "cleanup_closed_records",
      agentId: "agent",
      expectedGeneration: 7,
      expectedDigest: "a".repeat(64),
    }),
  );
  await vi.waitFor(() => expect(accepted.notify).toHaveBeenCalledTimes(1));
  // The preview closes once the computer confirms the removal.
  await expect.element(page.getByText(/Tone · m1 · writer/)).not.toBeInTheDocument();
});

test("cleanup with nothing removable says so and offers no removal", async () => {
  const empty = harness(preview([]), true);
  await mount(<BotsKnowledgeCleanup {...empty.props} />);
  await page.getByTestId("bot-record-storage-toggle").click();
  await page.getByText("Review closed-record cleanup").click();
  await expect.element(page.getByText(/No closed records can be removed/)).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Remove reviewed closed records" }))
    .toBeDisabled();
});

test("memory consent says in words whether memory is on and offers Turn on only when off", async () => {
  const onTurnOn = vi.fn();
  const snapshot = (memoryOn: boolean) =>
    ({
      generation: 1,
      binding: { policy: { memory: memoryOn } },
      latestCapture: null,
      archive: [],
      memories: [],
      proposals: [],
    }) as unknown as BotKnowledgeSnapshot;
  const view = await mount(
    <MemoryConsent snapshot={snapshot(false)} disabled={false} onTurnOn={onTurnOn} />,
  );
  await expect.element(page.getByTestId("memory-off-notice")).toBeVisible();
  await expect.element(page.getByRole("alert")).toBeVisible();
  await page.getByRole("button", { name: "botsKnowledge.memoryTurnOn" }).click();
  expect(onTurnOn).toHaveBeenCalledTimes(1);
  await view.render(
    <MemoryConsent snapshot={snapshot(true)} disabled={false} onTurnOn={onTurnOn} />,
  );
  await expect.element(page.getByTestId("memory-on-notice")).toBeVisible();
  expect(page.getByRole("button", { name: "botsKnowledge.memoryTurnOn" }).query()).toBeNull();
  await view.render(<MemoryConsent snapshot={null} disabled={false} onTurnOn={onTurnOn} />);
  expect(view.container.textContent).toBe("");
});

test("a lost save race shows the saved version and keeps the person's text choices", async () => {
  const actions = { onKeepMine: vi.fn(), onSaveAsNew: vi.fn(), onDismiss: vi.fn() };
  const view = await mount(
    <MemoryConflict
      action="save_memory"
      current={memory({ title: "Saved title", text: "Saved text", revision: 5 })}
      ownsDraft
      busy={false}
      {...actions}
    />,
  );
  await expect.element(page.getByText("Saved title")).toBeVisible();
  await expect.element(page.getByText("Saved text")).toBeVisible();
  await page.getByRole("button", { name: "botsKnowledge.conflictKeepMine" }).click();
  await page.getByRole("button", { name: "botsKnowledge.conflictSaveAsNew" }).click();
  expect(actions.onKeepMine).toHaveBeenCalledTimes(1);
  expect(actions.onSaveAsNew).toHaveBeenCalledTimes(1);

  // The memory is gone: only Save as new and Dismiss remain.
  await view.render(
    <MemoryConflict action="save_memory" current={null} ownsDraft busy={false} {...actions} />,
  );
  expect(page.getByRole("button", { name: "botsKnowledge.conflictKeepMine" }).query()).toBeNull();
  await expect
    .element(page.getByRole("button", { name: "botsKnowledge.conflictSaveAsNew" }))
    .toBeVisible();

  // A lost remove race never offers to overwrite.
  await view.render(
    <MemoryConflict
      action="delete_memory"
      current={memory()}
      ownsDraft
      busy={false}
      {...actions}
    />,
  );
  expect(page.getByRole("button", { name: "botsKnowledge.conflictKeepMine" }).query()).toBeNull();
  expect(page.getByRole("button", { name: "botsKnowledge.conflictSaveAsNew" }).query()).toBeNull();
  await page.getByRole("button", { name: "botsKnowledge.conflictReview" }).click();
  expect(actions.onDismiss).toHaveBeenCalledTimes(1);

  // While the latest version is being read, no choice is offered yet.
  await view.render(
    <MemoryConflict action="save_memory" current={memory()} ownsDraft busy {...actions} />,
  );
  await expect.element(page.getByText("botsKnowledge.conflictChecking")).toBeVisible();
  expect(page.getByRole("button").query()).toBeNull();
});
