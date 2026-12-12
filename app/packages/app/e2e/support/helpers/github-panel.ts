import path from "node:path";
import type { Page } from "@playwright/test";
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
