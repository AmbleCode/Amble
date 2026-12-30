import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { BotsHermesClient } from "./client";
import { BotCuratorPanel, BotImportPanel, BotProactivityPanel, BotsHermesSection } from "./index";

vi.mock("react-i18next", () => {
  // One stable translator, as the real hook gives: the panels reload when `t` changes.
  const translation = {
    t: (key: string, values?: Record<string, unknown>) =>
      values && "count" in values ? `${key}:${String(values.count)}` : key,
  };
  return {
    useTranslation: () => translation,
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
const session = vi.hoisted(() => ({
  owner: true,
  features: {} as Record<string, boolean>,
  client: null as unknown,
}));
vi.mock("@/stores/session-store", async (importOriginal) => {
  const state = () => ({
    sessions: {
      host: {
        serverInfo: {
          permissions: session.owner ? ["daemon.manage"] : [],
          features: session.features,
        },
      },
    },
  });
  const select = (selector: (value: ReturnType<typeof state>) => unknown) => selector(state());
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useSessionStore: Object.assign(select, { getState: state }),
  };
});
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => session.client,
}));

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
  const root = createRegistriesRoot(container);
  await act(async () =>
    root.render(
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        {node}
      </>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}

function client(overrides: Partial<BotsHermesClient> = {}): BotsHermesClient {
  return {
    botCurator: vi.fn(async () => {
      throw new Error("unused");
    }),
    botImport: vi.fn(async () => {
      throw new Error("unused");
    }),
    botProactivity: vi.fn(async () => {
      throw new Error("unused");
    }),
    ...overrides,
  } as BotsHermesClient;
}

test("Import preview shows a paused draft, lists excluded credential-looking files and creates nothing", async () => {
  const botImport = vi.fn(async () => ({
    type: "draft" as const,
    draft: {
      name: "Researcher",
      instructions: "Look things up.",
      schedules: [{ name: "Morning", cron: "0 9 * * *", timezone: null, enabled: false as const }],
      skills: [{ name: "summarise", status: "pending_review" as const }],
      connections: [{ provider: "github", name: null }],
      files: ["notes.md"],
      excluded: [{ name: ".env", reason: "credential_looking_filename" as const }],
    },
  }));
  const fake = client({ botImport });
  const container = await mount(<BotImportPanel client={fake} />);
  // Nothing typed: the panel says so and never asks the computer.
  await page.getByTestId("bot-import-preview").click();
  await expect.element(page.getByText("botImport.empty")).toBeVisible();
  expect(botImport).not.toHaveBeenCalled();

  await page.getByTestId("bot-import-json").fill('{"name":"Researcher"}');
  await page.getByTestId("bot-import-preview").click();
  expect(botImport).toHaveBeenCalledWith({ action: "preview", json: '{"name":"Researcher"}' });
  await expect.element(page.getByText("Researcher", { exact: true })).toBeVisible();
  await expect.element(page.getByText("botImport.paused:1")).toBeVisible();
  await expect.element(page.getByText("botImport.excluded:1")).toBeVisible();
  await expect.element(page.getByText("botImport.nothingCreated")).toBeVisible();
  // The excluded file's name is never shown as an imported file.
  expect(container.textContent).toContain("notes.md");
  expect(container.textContent).not.toContain(".env");
  // Preview is the only request: no create, schedule, skill or grant call exists on this panel.
  expect(botImport).toHaveBeenCalledTimes(1);
});

test("Import preview reports an unreadable package", async () => {
  const fake = client({
    botImport: vi.fn(async () => {
      throw new Error("BOT_IMPORT_INVALID");
    }),
  });
  await mount(<BotImportPanel client={fake} />);
  await page.getByTestId("bot-import-json").fill("not json");
  await page.getByTestId("bot-import-preview").click();
  await expect.element(page.getByText("botImport.invalid")).toBeVisible();
});

test("Skill upkeep previews stale skills, pins one, runs only when on, and asks to restore", async () => {
  let pinned = false;
  const botCurator = vi.fn(async (request: { action: string }) => {
    switch (request.action) {
      case "get_settings":
      case "save_settings":
        return {
          type: "settings" as const,
          settings: { enabled: false, staleDays: 30, archiveDays: 90 },
        };
      case "preview":
        return {
          type: "preview" as const,
          settings: { enabled: false, staleDays: 30, archiveDays: 90 },
          candidates: [
            {
              skillName: "old-skill",
              scope: "project" as const,
              projectId: "p",
              origin: "agent" as const,
              pinned,
              scheduled: false,
              ageDays: 40.7,
              state: "stale" as const,
            },
          ],
          skipped: [{ skillName: "kept", reason: "pinned" as const }],
        };
      case "list_archived":
        return {
          type: "archived" as const,
          items: [{ proposalId: "prop-1", skillName: "gone-skill", projectId: "p", archivedAt: 1 }],
        };
      case "pin":
        pinned = true;
        return { type: "pin" as const, pinned: true };
      case "request_restore":
        return { type: "restore_requested" as const, proposalId: "prop-1" };
      default:
        throw new Error(request.action);
    }
  }) as unknown as BotsHermesClient["botCurator"];
  await mount(<BotCuratorPanel client={client({ botCurator })} />);
  await expect.element(page.getByText("old-skill", { exact: true })).toBeVisible();
  await expect.element(page.getByText("botCurator.skipped:1")).toBeVisible();
  // Off: the run button is unavailable.
  await expect.element(page.getByTestId("bot-curator-run")).toBeDisabled();
  await page.getByText("botCurator.pin", { exact: true }).click();
  expect(botCurator).toHaveBeenCalledWith(
    expect.objectContaining({ action: "pin", skillName: "old-skill", projectId: "p" }),
  );
  // The computer's answer, read again after the pin, keeps it pinned.
  await expect.element(page.getByText("botCurator.unpin", { exact: true })).toBeVisible();
  await page.getByText("botCurator.restore", { exact: true }).click();
  expect(botCurator).toHaveBeenCalledWith({ action: "request_restore", proposalId: "prop-1" });
  await expect.element(page.getByText("botCurator.restoreQueued")).toBeVisible();
  await userEvent.keyboard("{Escape}");
});

test("the section shows each panel only for an Owner on a computer that offers it", async () => {
  session.client = client();
  session.owner = true;
  session.features = { botImport: true };
  const container = await mount(<BotsHermesSection serverId="host" />);
  await expect.element(page.getByTestId("bots-hermes-import")).toBeVisible();
  expect(container.querySelector('[data-testid="bots-hermes-curator"]')).toBeNull();
  await cleanup?.();

  // An older computer advertises none of them, so none shows.
  session.features = {};
  const older = await mount(<BotsHermesSection serverId="host" />);
  expect(older.textContent).toBe("");
  await cleanup?.();

  // A non-Owner never sees them, even on a computer that offers them.
  session.owner = false;
  session.features = { botImport: true, botCurator: true };
  const viewer = await mount(<BotsHermesSection serverId="host" />);
  expect(viewer.textContent).toBe("");
});

test("Proactivity settings load, switch the look between a schedule and times of day, and send the lists the person typed", async () => {
  const stored = {
    enabled: true,
    wantsToHear: ["trip changes"],
    doNotWantToHear: [],
    style: "",
    lookTimes: ["morning" as const],
    lookEvery: null,
    allowedWithoutAsking: [],
  };
  const botProactivity = vi.fn(
    async (request: { action: "get" } | { action: "set"; settings: Partial<typeof stored> }) =>
      request.action === "get" ? stored : { ...stored, ...request.settings },
  );
  await mount(<BotProactivityPanel client={client({ botProactivity } as never)} />);
  await expect.element(page.getByTestId("bot-proactivity-wants")).toHaveValue("trip changes");
  // One picker: a schedule replaces the times of day...
  await page.getByTestId("bot-proactivity-look-button").click();
  await page.getByText("Every hour", { exact: true }).click();
  expect(botProactivity).toHaveBeenLastCalledWith({
    action: "set",
    settings: { lookTimes: [], lookEvery: "hourly" },
  });
  // ...and a time of day replaces the schedule.
  await page.getByTestId("bot-proactivity-look-button").click();
  await page.getByText("botsProactivity.evening", { exact: true }).click();
  expect(botProactivity).toHaveBeenLastCalledWith({
    action: "set",
    settings: { lookTimes: ["evening"], lookEvery: null },
  });
  await page.getByTestId("bot-proactivity-avoid").fill("newsletters\nsales");
  await page.getByTestId("bot-proactivity-save").click();
  expect(botProactivity).toHaveBeenLastCalledWith({
    action: "set",
    settings: {
      wantsToHear: ["trip changes"],
      doNotWantToHear: ["newsletters", "sales"],
      allowedWithoutAsking: [],
      style: "",
    },
  });
});

test("the Proactive Bots section shows only for an Owner on a computer that offers it", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  session.client = client({
    botProactivity: vi.fn(async () => ({
      enabled: true,
      wantsToHear: [],
      doNotWantToHear: [],
      style: "",
      lookTimes: [],
      lookEvery: null,
      allowedWithoutAsking: [],
    })),
  } as never);
  session.owner = true;
  session.features = { botProactivity: true };
  await mount(<BotsHermesSection serverId="host" />);
  await expect.element(page.getByTestId("bots-hermes-proactivity")).toBeVisible();
  await cleanup?.();
  session.features = {};
  const older = await mount(<BotsHermesSection serverId="host" />);
  expect(older.textContent).toBe("");
});
