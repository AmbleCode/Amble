import { expect, type Page } from "../fixtures";
import type { SeedDaemonClient } from "./seed-client";

// What the Bots journeys share, in both layouts: the seeded device, the worker's computer and what
// each journey reads back from them.

export const SIZES = [
  [1440, "dark"],
  [390, "light"],
] as const;

type Theme = (typeof SIZES)[number][1];

export interface SeedBot {
  id: string;
  name: string;
  instructions: string;
  spaceId: null;
  modelBinding?: { serverId: string; provider: string; model: string };
}

interface SeedChat {
  draftId: string;
  dotId: string;
  pageId: null;
  title: string;
  createdAt: number;
  serverId: string;
  workspaceId: string;
  agentId: string;
}

/** The daemon calls these journeys need beyond the shared seed client. */
export interface BotsJourneyClient {
  fetchAgent(options: {
    agentId: string;
  }): Promise<{ agent: { id: string; pendingPermissions?: unknown[] } } | null>;
  scheduleCreate(input: {
    prompt: string;
    name?: string;
    cadence: { type: "cron"; expression: string };
    target: { type: "agent"; agentId: string };
    runOnCreate: boolean;
  }): Promise<{ schedule: { id: string } | null; error: string | null }>;
  scheduleInspect(input: {
    id: string;
  }): Promise<{ schedule: { status: string } | null; error: string | null }>;
  scheduleLogs(input: { id: string }): Promise<{ runs: unknown[]; error: string | null }>;
  scheduleDelete(input: { id: string }): Promise<{ error: string | null }>;
}

export function mockModel(serverId: string) {
  return { serverId, provider: "mock", model: "ten-second-stream" };
}

/** Seeds this browser's Bots data and appearance once; a reload keeps what the app saved. */
export async function seedBots(
  page: Page,
  input: {
    theme: Theme;
    dots: SeedBot[];
    selectedDotId?: string | null;
    tasks?: Record<string, string>;
    chats?: SeedChat[];
    layout?: "current" | "next";
  },
) {
  // This worker owns its isolated daemon. Keep installed and development hosts out of discovery.
  await page.route(/:(6767|6768|6770)\b/, (route) => route.abort());
  await page.routeWebSocket(/:(6767|6768|6770)\b/, (socket) => socket.close());
  await page.addInitScript(
    ({ theme, dots, selectedDotId, tasks, chats, layout }) => {
      if (localStorage.getItem("amble.bots-main-paths.e2e")) return;
      localStorage.setItem("amble.bots-main-paths.e2e", "seeded");
      localStorage.setItem("amble-bots-ui-v1", JSON.stringify({ version: 1, layout }));
      localStorage.setItem(
        "@paseo:app-settings",
        JSON.stringify({ botEnabled: true, theme, experienceMode: "developer" }),
      );
      localStorage.setItem(
        "amble-dots-v1",
        JSON.stringify({
          version: 1,
          spaces: [],
          dots,
          pages: [],
          tab: "dots",
          selectedDotId,
          selectedSpaceId: null,
          selectedPageId: null,
          tasks,
          query: "",
          layout: "list",
          sort: "recent",
          chats,
        }),
      );
    },
    {
      theme: input.theme,
      dots: input.dots,
      selectedDotId: input.selectedDotId ?? null,
      tasks: input.tasks ?? {},
      chats: input.chats ?? [],
      layout: input.layout ?? "current",
    },
  );
}

/** Bots data can render before its computer connects; wait for this worker's daemon. */
export async function waitForHost(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId("wide-shell")).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId("sidebar-host-connection-status")).toHaveAttribute(
    "aria-label",
    "Connected",
    { timeout: 45_000 },
  );
}

export async function setWidth(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await expect(page.getByTestId(width < 900 ? "compact-shell" : "wide-shell")).toBeVisible();
}

type JourneyTimelineClient = Pick<SeedDaemonClient, "fetchAgentTimeline">;

/** The user messages the Bot's agent has received, read from its computer. */
export async function userMessages(
  client: JourneyTimelineClient,
  agentId: string,
): Promise<string[]> {
  const timeline = await client.fetchAgentTimeline(agentId, {
    direction: "tail",
    projection: "projected",
    limit: 0,
    preferCached: false,
  });
  return timeline.entries.flatMap(({ item }) => (item.type === "user_message" ? [item.text] : []));
}

/** The Bot's saved chat once its computer has made the agent. */
export async function savedAgentId(page: Page): Promise<string> {
  let agentId: unknown;
  await expect
    .poll(
      async () => {
        agentId = (await savedBots(page)).chats[0]?.agentId;
        return typeof agentId === "string" && agentId.length > 0;
      },
      { timeout: 45_000 },
    )
    .toBe(true);
  return agentId as string;
}

/** The first Send makes the Bot's chat in a new project on the computer; the journey removes it. */
export async function removeBotChatProject(page: Page, client: SeedDaemonClient): Promise<void> {
  const workspaceId = (await savedBots(page)).chats[0]?.workspaceId;
  const entry = (await client.fetchWorkspaces()).entries.find((row) => row.id === workspaceId);
  if (entry) await client.removeProject(entry.projectId);
}

export function composer(page: Page) {
  return page.getByRole("textbox", { name: "Message agent...", exact: true }).filter({
    visible: true,
  });
}

export async function savedBots(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("amble-dots-v1")!));
}
