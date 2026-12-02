// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { waitForSidebarHydration } from "../support/helpers/workspace-ui";
import {
  openNewWorkspaceComposer,
  submitNewWorkspaceEmpty,
  submitNewWorkspacePrompt,
} from "../support/helpers/new-workspace";
import { seedWorkspace, type SeededWorkspace } from "../support/helpers/seed-client";
import {
  expectChatLaunchSelected,
  expectTerminalLaunchSelected,
  expectTerminalOutputContains,
  expectWorkspaceOpensWithTerminalTab,
  fillTerminalPrompt,
  patchTerminalProfiles,
  seedTerminalProfiles,
  selectChatLaunch,
  selectLaunchOption,
  submitTerminalLaunch,
  type TerminalProfile,
  type TerminalProfileSeed,
} from "../support/helpers/new-workspace-launch";

// Wait for input until project cleanup kills the terminal. A fixed lifetime
// can expire before a busy browser attaches or finishes revisiting the composer.
const PROMPT_PROFILE: TerminalProfile = {
  id: "e2e-memory-profile",
  name: "Memory Profile",
  command: "/bin/sh",
  args: ["-c", 'echo remembered: "$0"; exec cat', "{{{prompt}}}"],
};

function hasLeftNewWorkspaceRoute(url: URL): boolean {
  return !/\/new(?:\?.*)?$/.test(`${url.pathname}${url.search}`);
}

test.describe("New workspace: launch target memory", () => {
  let workspace: SeededWorkspace;
  let profileSeed: TerminalProfileSeed;

  test.beforeEach(async () => {
    workspace = await seedWorkspace({ repoPrefix: "launch-memory-" });
    profileSeed = await seedTerminalProfiles([PROMPT_PROFILE]);
  });

  test.afterEach(async () => {
    await profileSeed.restore();
    await workspace?.cleanup();
  });

  test("remembers the launch target across visits, and a removed profile falls back to chat instead of a dead entry", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await gotoAppShell(page);
    await waitForSidebarHydration(page);

    const openNewWorkspace = () =>
      openNewWorkspaceComposer(page, {
        projectKey: workspace.projectKey,
        projectDisplayName: workspace.projectDisplayName,
      });

    await test.step("launching a terminal profile preselects it the next time New workspace opens", async () => {
      await openNewWorkspace();
      await selectLaunchOption(page, PROMPT_PROFILE.id);
      await expectTerminalLaunchSelected(page, PROMPT_PROFILE.name);
      await fillTerminalPrompt(page, "remember me");
      await submitTerminalLaunch(page);
      await expectWorkspaceOpensWithTerminalTab(page);
      await expectTerminalOutputContains(page, "remembered: remember me");

      await openNewWorkspace();
      await expectTerminalLaunchSelected(page, PROMPT_PROFILE.name);
    });

    await test.step("switching to Chat and submitting preselects Chat the next time", async () => {
      await selectChatLaunch(page);
      await expectChatLaunchSelected(page);
      await submitNewWorkspacePrompt(page, "hello from chat");
      // The chat handoff navigates asynchronously (draft -> created agent). Let
      // it fully settle before moving on, so it can't fire a late redirect
      // that races the next step's navigation.
      await page.waitForURL(hasLeftNewWorkspaceRoute, { timeout: 30_000 });

      await openNewWorkspace();
      await expectChatLaunchSelected(page);
    });

    await test.step("re-selecting the terminal profile, then removing it daemon-side, falls back to Chat rather than a dead entry", async () => {
      await selectLaunchOption(page, PROMPT_PROFILE.id);
      await expectTerminalLaunchSelected(page, PROMPT_PROFILE.name);
      await fillTerminalPrompt(page, "second run");
      await submitTerminalLaunch(page);
      await expectWorkspaceOpensWithTerminalTab(page);

      await patchTerminalProfiles([]);

      await openNewWorkspace();
      await expectChatLaunchSelected(page);
    });
  });

  test("Make an app keeps saved launch memory until an intent or profile is explicitly chosen", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await gotoAppShell(page);
    await waitForSidebarHydration(page);
    const openNewWorkspace = () =>
      openNewWorkspaceComposer(page, {
        projectKey: workspace.projectKey,
        projectDisplayName: workspace.projectDisplayName,
      });
    const openMakeApp = async () => {
      await openNewWorkspace();
      // Enter the exact route intent produced after durable folder approval,
      // retaining this seeded project's real host/project context.
      const url = new URL(page.url());
      url.searchParams.set("intent", "new-app");
      // This fixture normally reseeds preferences on every full navigation.
      // Preserve the value saved by the real submit path for this route entry.
      await page.evaluate(() => {
        const nonce = localStorage.getItem("@paseo:e2e-seed-nonce");
        if (!nonce) throw new Error("Missing E2E seed nonce");
        localStorage.setItem("@paseo:e2e-disable-default-seed-once", nonce);
      });
      await page.goto(url.toString());
      await waitForSidebarHydration(page);
      await expectChatLaunchSelected(page);
    };

    await test.step("save a terminal profile through the ordinary terminal submit path", async () => {
      await openNewWorkspace();
      await selectLaunchOption(page, PROMPT_PROFILE.id);
      await fillTerminalPrompt(page, "saved preference");
      await submitTerminalLaunch(page);
      await expectWorkspaceOpensWithTerminalTab(page);
    });

    for (const submission of ["chat", "empty"] as const) {
      await test.step(`the one-shot Chat override preserves the terminal preference after ${submission} submission`, async () => {
        await openMakeApp();
        if (submission === "chat") await submitNewWorkspacePrompt(page, "Make a habit tracker");
        else await submitNewWorkspaceEmpty(page);
        await page.waitForURL(hasLeftNewWorkspaceRoute, { timeout: 30_000 });
        await openNewWorkspace();
        await expectTerminalLaunchSelected(page, PROMPT_PROFILE.name);
      });
    }

    await test.step("explicitly selecting Chat on Make an app still saves that launch preference", async () => {
      await openMakeApp();
      await selectChatLaunch(page);
      await submitNewWorkspaceEmpty(page);
      await page.waitForURL(hasLeftNewWorkspaceRoute, { timeout: 30_000 });
      await openNewWorkspace();
      await expectChatLaunchSelected(page);
    });

    await test.step("explicitly selecting a terminal profile on Make an app still saves through terminal submission", async () => {
      await openMakeApp();
      await selectLaunchOption(page, PROMPT_PROFILE.id);
      await fillTerminalPrompt(page, "explicit profile");
      await submitTerminalLaunch(page);
      await expectWorkspaceOpensWithTerminalTab(page);
      await openNewWorkspace();
      await expectTerminalLaunchSelected(page, PROMPT_PROFILE.name);
    });
  });
});
