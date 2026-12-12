import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { connectNewWorkspaceDaemonClient } from "./new-workspace";
import { approveClientPluginsInUi } from "./plugin-execution-approval";

/**
 * The GitHub panel, with its Git tools, is an add-on. Installs it on the shared host the way the
 * gallery does; `dispose` removes it so later specs see the host as they found it.
 */
export async function installGithubPanel(): Promise<{ dispose: () => Promise<void> }> {
  const client = await connectNewWorkspaceDaemonClient({ ownProjects: false });
  const previous = (await client.getDaemonConfig()).config.pluginsEnabled;
  await client.patchDaemonConfig({ pluginsEnabled: true });
  await client.installDirectoryPlugin(
    path.resolve(__dirname, "../../../../../extensions/github-panel"),
  );
  return {
    dispose: async () => {
      try {
        await client.removePlugin("github-panel");
        await client.patchDaemonConfig({ pluginsEnabled: previous });
      } finally {
        await client.close();
      }
    },
  };
}

/** A computer's plugin code runs in the app only after the person allows it, once per browser. */
export async function allowGithubPanel(page: Page): Promise<void> {
  await approveClientPluginsInUi(page, ["github-panel"]);
}

/**
 * Opens a section of the repository panel. A wide panel keeps only Changes and History as tabs and
 * the rest under its views menu; a narrow one lists them all in a picker.
 */
export async function selectRepositorySection(page: Page, section: string): Promise<void> {
  const repository = page.getByTestId("repository-panel").filter({ visible: true }).last();
  const destination = page
    .getByTestId(`repository-section-${section}`)
    .filter({ visible: true })
    .last();
  const picker = repository.getByTestId("repository-section-trigger").filter({ visible: true });
  const menu = repository.getByTestId("repository-views-menu").filter({ visible: true });
  // Changes and History are never under the views menu. A wide panel draws their tabs in the file
  // rail, which can appear after the toolbar's menu, so only the tab or the picker will do.
  const isMainSection = section === "changes" || section === "history";
  const ready = isMainSection ? destination.or(picker) : destination.or(picker).or(menu);
  await expect(ready.first()).toBeVisible({ timeout: 30_000 });
  if (!(await destination.isVisible())) {
    if (await picker.isVisible()) await picker.click();
    else await menu.click();
  }
  await destination.click();
}
