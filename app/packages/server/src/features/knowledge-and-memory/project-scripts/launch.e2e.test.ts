import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { createTerminalManager } from "../../../terminal/terminal-manager.js";
import { discoverProjectScripts } from "./discovery.js";
import { spawnWorkspaceScript } from "../../../server/worktree-bootstrap.js";
import { ScriptRouteStore } from "../../../server/service-proxy.js";
import { WorkspaceScriptRuntimeStore } from "../../../server/workspace-script-runtime-store.js";
import { createTestProjectConfigStore } from "../../../test-utils/project-config-store.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

test("a saved discovery of a nested npm script runs and reruns in its own directory through a real managed terminal", async () => {
  const root = await createTempDir("amble-discovered-launch-", { cleanup: "manual" });
  const nested = path.join(root, "apps", "my app");
  const terminals = createTerminalManager();
  try {
    await mkdir(nested, { recursive: true });
    await writeFile(path.join(root, "package.json"), JSON.stringify({ workspaces: ["apps/*"] }));
    await writeFile(
      path.join(nested, "package.json"),
      JSON.stringify({ scripts: { smoke: "node smoke.cjs" } }),
    );
    await writeFile(
      path.join(nested, "smoke.cjs"),
      'require("node:fs").appendFileSync("started.txt", process.cwd() + "\\n");',
    );
    // What project settings does when a person saves a discovered script.
    const scripts = { "apps/my app:smoke": discoverProjectScripts(root)["apps/my app:smoke"] };
    await writeFile(path.join(root, "paseo.json"), JSON.stringify({ scripts }));
    const options = {
      repoRoot: root,
      projectConfigStore: createTestProjectConfigStore(),
      workspaceId: root,
      projectSlug: "fixture",
      branchName: null,
      scriptName: "apps/my app:smoke",
      serviceProxy: new ScriptRouteStore(),
      runtimeStore: new WorkspaceScriptRuntimeStore(),
      terminalManager: terminals,
    };
    for (let run = 1; run <= 2; run++) {
      const result = await spawnWorkspaceScript(options);
      await expect
        .poll(
          async () => {
            const content = await readFile(path.join(nested, "started.txt"), "utf8").catch(
              () => "",
            );
            return content.trim().split(/\r?\n/).filter(Boolean);
          },
          { timeout: 20000 },
        )
        .toEqual(Array(run).fill(nested));
      // Windows cmd does not emit POSIX shell completion markers. Closing the managed
      // terminal exercises launcher cleanup before the next invocation.
      await terminals.killTerminalAndWait(result.terminalId);
      expect(
        options.runtimeStore.get({ workspaceId: root, scriptName: options.scriptName })?.lifecycle,
      ).toBe("stopped");
    }
    expect(options.serviceProxy.listRoutes()).toEqual([]);
    expect(await readFile(path.join(root, "package.json"), "utf8")).toBe(
      JSON.stringify({ workspaces: ["apps/*"] }),
    );
  } finally {
    terminals.killAll();
    await removeTempDir(root);
  }
});
