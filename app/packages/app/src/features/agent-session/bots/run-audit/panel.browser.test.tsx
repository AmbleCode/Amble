import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  BotRunAuditEntry as BotsRunAuditEntry,
  BotRunAuditRequest,
  BotRunAuditResult,
} from "@getpaseo/protocol/bot-run-audit";
import { i18n } from "@/i18n/i18next";
import { darkTheme } from "@/styles/theme";
import { ASK_MODEL_KEY } from "./ask";
import { modelChoiceId } from "./ask-model";
import { RunAuditPanel } from "./panel";

const saved = new Map<string, string>();
vi.mock("@/storage/legacy-key-storage", () => ({
  default: {
    getItem: async (key: string) => saved.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      saved.set(key, value);
    },
    removeItem: async (key: string) => {
      saved.delete(key);
    },
  },
}));

vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme, rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) => (typeof styles === "function" ? styles(theme) : styles),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: unknown, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: unknown, rt?: object) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme, { breakpoint: "md" }),
          ...uniProps?.(theme, { breakpoint: "md" }),
        });
      },
  };
});

const entry = (seq: number, patch: Partial<BotsRunAuditEntry> = {}): BotsRunAuditEntry => ({
  seq,
  runId: `run-${seq}`,
  phase: "started",
  at: Date.now() - seq * 60_000,
  botId: `bot-${seq}`,
  initiator: { kind: "schedule", sourceId: null },
  action: `action-${seq}`,
  secretRequested: false,
  detail: null,
  ...patch,
});
const entries = (list: BotsRunAuditEntry[], next: number | null = null): BotRunAuditResult => ({
  type: "entries",
  entries: list,
  nextBeforeSeq: next,
});

let root: Root;
let container: HTMLDivElement;
const botsRunAudit = vi.fn<(request: BotRunAuditRequest) => Promise<BotRunAuditResult>>();
const client = { botRunAudit: botsRunAudit };
async function show() {
  await act(async () => root.render(<RunAuditPanel client={client} />));
}
beforeEach(async () => {
  await i18n.changeLanguage("en");
  botsRunAudit.mockReset();
  container = document.createElement("div");
  container.style.cssText = `max-width:720px;margin:auto;padding:24px;background:${darkTheme.colors.surface0};min-height:500px`;
  document.body.append(container);
  root = createRegistriesRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

test("renders rows with plain initiator labels and marks failures in text", async () => {
  botsRunAudit.mockResolvedValue(
    entries([
      entry(2, { initiator: { kind: "handoff", sourceId: "x" } }),
      entry(1, {
        phase: "failed",
        detail: "No credits",
        initiator: { kind: "person", sourceId: null },
      }),
    ]),
  );
  await show();
  await expect.element(page.getByText("bot-2 · action-2")).toBeVisible();
  await expect.element(page.getByText("Another bot (handoff)")).toBeVisible();
  await expect.element(page.getByText("You · Failed")).toBeVisible();
  await expect.element(page.getByText("No credits")).toBeVisible();
  expect(botsRunAudit).toHaveBeenCalledWith({ action: "query", query: { limit: 50 } });
});

test("Automated runs only asks the host for unattended runs", async () => {
  botsRunAudit.mockResolvedValue(entries([entry(1)]));
  await show();
  await page.getByRole("switch", { name: "Automated runs only" }).click();
  await expect.poll(() => botsRunAudit.mock.calls.length).toBe(2);
  expect(botsRunAudit).toHaveBeenLastCalledWith({
    action: "query",
    query: { limit: 50, unattended: true },
  });
});

test("Load more appends older rows using beforeSeq", async () => {
  botsRunAudit
    .mockResolvedValueOnce(entries([entry(3), entry(2)], 2))
    .mockResolvedValueOnce(entries([entry(1)]));
  await show();
  await page.getByRole("button", { name: "Load more" }).click();
  await expect.element(page.getByText("bot-1 · action-1")).toBeVisible();
  await expect.element(page.getByText("bot-3 · action-3")).toBeVisible();
  expect(botsRunAudit).toHaveBeenLastCalledWith({
    action: "query",
    query: { limit: 50, beforeSeq: 2 },
  });
  expect(page.getByRole("button", { name: "Load more" }).elements()).toHaveLength(0);
});

test("a late response for an old filter does not replace the newer list", async () => {
  let release: (value: BotRunAuditResult) => void = () => undefined;
  botsRunAudit
    .mockImplementationOnce(() => new Promise((resolve) => (release = resolve)))
    .mockResolvedValueOnce(entries([entry(7)]));
  await show();
  await page.getByRole("switch", { name: "Automated runs only" }).click();
  await expect.element(page.getByText("bot-7 · action-7")).toBeVisible();
  await act(async () => release(entries([entry(9)])));
  expect(page.getByText("bot-9 · action-9").elements()).toHaveLength(0);
  await expect.element(page.getByText("bot-7 · action-7")).toBeVisible();
});

test("empty states differ for no history and a filter with no match", async () => {
  botsRunAudit.mockResolvedValue(entries([]));
  await show();
  await expect.element(page.getByText("No runs recorded yet")).toBeVisible();
  await page.getByRole("switch", { name: "Automated runs only" }).click();
  await expect.element(page.getByText("Nothing matches this filter")).toBeVisible();
});

test("unavailable shows Retry that only re-reads", async () => {
  botsRunAudit.mockRejectedValueOnce(new Error("BOT_RUN_AUDIT_UNAVAILABLE"));
  botsRunAudit.mockResolvedValueOnce(entries([entry(1)]));
  await show();
  await expect.element(page.getByText("Could not read the activity log.")).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect.element(page.getByText("bot-1 · action-1")).toBeVisible();
  expect(botsRunAudit.mock.calls.map(([request]) => request.action)).toEqual(["query", "query"]);
});

test("denied is stated without a retry", async () => {
  botsRunAudit.mockRejectedValue(new Error("BOT_RUN_AUDIT_DENIED"));
  await show();
  await expect
    .element(page.getByText("Only the computer owner can read the activity log."))
    .toBeVisible();
  expect(page.getByRole("button", { name: "Retry" }).elements()).toHaveLength(0);
});

test("Export CSV downloads the host's csv as chords-activity-log.csv", async () => {
  botsRunAudit.mockImplementation(async (request) =>
    request.action === "export"
      ? { type: "csv", csv: "seq,botId\n1,bot-1\n", rows: 1 }
      : entries([entry(1)]),
  );
  const blobs: Blob[] = [];
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    blobs.push(blob as Blob);
    return "blob:test";
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  const names: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
    function (this: HTMLAnchorElement) {
      names.push(this.download);
    },
  );
  await show();
  await page.getByRole("button", { name: "Export CSV" }).click();
  await expect.poll(() => names).toEqual(["chords-activity-log.csv"]);
  expect(await blobs[0]!.text()).toBe("seq,botId\n1,bot-1\n");
  expect(botsRunAudit).toHaveBeenLastCalledWith({ action: "export", query: {} });
});

const choice = { provider: "claude", model: "model-a", label: "Claude · Model A" };
const answering = (answer: BotRunAuditResult) => async (request: BotRunAuditRequest) => {
  if (request.action === "ask_models") return { type: "models" as const, models: [choice] };
  if (request.action === "ask") return answer;
  return entries([entry(1)]);
};
async function askQuestion(text: string) {
  saved.set(ASK_MODEL_KEY, modelChoiceId(choice));
  await act(async () => root.render(<RunAuditPanel client={client} canAsk />));
  await page.getByTestId("run-audit-ask-toggle").click();
  await expect.element(page.getByText("No log rows are sent.", { exact: false })).toBeVisible();
  await page.getByRole("textbox", { name: "Your question" }).fill(text);
  await page.getByTestId("run-audit-ask-send").click();
}

test("a computer that cannot answer questions shows no question row", async () => {
  botsRunAudit.mockResolvedValue(entries([entry(1)]));
  await show();
  await expect.element(page.getByText("bot-1 · action-1")).toBeVisible();
  expect(page.getByTestId("run-audit-ask-toggle").elements()).toHaveLength(0);
});

test("an answer filters the rows, says so in words, and can be cleared", async () => {
  botsRunAudit.mockImplementation(
    answering({
      type: "answer",
      answerable: "partly",
      unanswered: "The log cannot search by app.",
      filters: { botId: "bot-1", phase: "failed" },
      botName: "Research",
    }),
  );
  await askQuestion("What did Research break in Gmail?");
  await expect
    .element(page.getByText("Showing rows for your question: Bot: Research · Failed"))
    .toBeVisible();
  await expect.element(page.getByText("The log cannot search by app.")).toBeVisible();
  expect(botsRunAudit).toHaveBeenCalledWith(
    expect.objectContaining({
      action: "ask",
      question: "What did Research break in Gmail?",
      provider: "claude",
      model: "model-a",
    }),
  );
  await expect
    .poll(() => botsRunAudit.mock.calls.at(-1)?.[0])
    .toEqual({ action: "query", query: { limit: 50, botId: "bot-1", phase: "failed" } });
  expect(page.getByTestId("run-audit-unattended").elements()).toHaveLength(0);
  await page.getByRole("button", { name: "Show all rows" }).click();
  await expect
    .poll(() => botsRunAudit.mock.calls.at(-1)?.[0])
    .toEqual({ action: "query", query: { limit: 50 } });
  await expect.element(page.getByTestId("run-audit-unattended")).toBeVisible();
});

test("a question the log cannot answer says so and leaves the rows alone", async () => {
  botsRunAudit.mockImplementation(
    answering({
      type: "answer",
      answerable: "no",
      unanswered: "The log has no costs.",
      filters: {},
      botName: null,
    }),
  );
  await askQuestion("What did that cost?");
  await expect.element(page.getByText("The log can't answer this.")).toBeVisible();
  await expect.element(page.getByText("The log has no costs.")).toBeVisible();
  expect(botsRunAudit.mock.calls.filter(([request]) => request.action === "query")).toHaveLength(1);
});

test("a failed question keeps the words and says how to go on", async () => {
  botsRunAudit.mockImplementation(async (request) => {
    if (request.action === "ask") throw new Error("BOT_RUN_AUDIT_UNAVAILABLE");
    return request.action === "ask_models"
      ? { type: "models", models: [choice] }
      : entries([entry(1)]);
  });
  await askQuestion("What failed?");
  await expect
    .element(page.getByText("Couldn't turn that question into filters.", { exact: false }))
    .toBeVisible();
  await expect
    .element(page.getByRole("textbox", { name: "Your question" }))
    .toHaveValue("What failed?");
});
