import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "../support/fixtures";
import { seedWorkspace } from "../support/helpers/seed-client";
import {
  openProjects,
  openProjectSettings,
  editWorktreeSetup,
  clickSaveProjectSettings,
} from "../support/helpers/project-settings";

const metadata = JSON.stringify({ dependencies: { vite: "1" }, scripts: { dev: "vite" } });

test.use({
  e2eDaemonConfig: {
    version: 1,
    pluginsEnabled: false,
    daemon: { mcp: { enabled: false, injectIntoAgents: false }, browserTools: { enabled: false } },
    agents: {
      providers: Object.fromEntries(
        ["claude", "codex", "copilot", "opencode", "pi", "omp"].map((provider) => [
          provider,
          { enabled: false },
        ]),
      ),
      metadataGeneration: { providers: [] },
    },
  },
});

test("preview proposal joins the existing draft and is saved only on request", async ({ page }) => {
  const workspace = await seedWorkspace({ repoPrefix: "amble-preview-ui-", git: false });
  try {
    await writeFile(path.join(workspace.repoPath, "package.json"), metadata);
    await openProjects(page);
    await openProjectSettings(page, workspace.projectDisplayName);
    await editWorktreeSetup(page, ["echo preserve draft"]);
    await page.getByTestId("preview-detect").click();
    await expect(page.getByTestId("preview-proposal")).toContainText("--port 5173 --strictPort");
    await expect(readFile(path.join(workspace.repoPath, "amble.json"))).rejects.toMatchObject({
      code: "ENOENT",
    });
    await page.getByTestId("preview-apply").click();
    await expect(page.getByTestId("scripts-list")).toContainText("preview");
    await expect(readFile(path.join(workspace.repoPath, "amble.json"))).rejects.toMatchObject({
      code: "ENOENT",
    });
    await clickSaveProjectSettings(page);
    // The host writes the file after the click; keep polling until it exists.
    await expect
      .poll(async () => {
        const saved = await readFile(path.join(workspace.repoPath, "amble.json"), "utf8").catch(
          () => null,
        );
        return saved === null ? {} : JSON.parse(saved);
      })
      .toMatchObject({
        worktree: { setup: "echo preserve draft" },
        scripts: {
          preview: {
            type: "service",
            port: 5173,
            command: "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
          },
        },
      });
  } finally {
    await workspace.cleanup();
  }
});

test("preview errors stay visible and the user can correct the port and retry", async ({
  page,
}) => {
  const workspace = await seedWorkspace({ repoPrefix: "amble-preview-error-", git: false });
  try {
    await writeFile(path.join(workspace.repoPath, "package.json"), metadata);
    await openProjects(page);
    await openProjectSettings(page, workspace.projectDisplayName);
    await page.getByTestId("preview-port").fill("0");
    await page.getByTestId("preview-detect").click();
    await expect(page.getByTestId("preview-error")).toContainText("between 1 and 65535");
    await expect(page.getByTestId("preview-apply")).toHaveCount(0);
    await page.getByTestId("preview-port").fill("5174");
    await page.getByTestId("preview-detect").click();
    // A framework with its own default port keeps it; the typed port is only a fallback.
    await expect(page.getByTestId("preview-proposal")).toContainText("--port 5173 --strictPort");
    await expect(page.getByTestId("preview-error")).toHaveCount(0);
  } finally {
    await workspace.cleanup();
  }
});
