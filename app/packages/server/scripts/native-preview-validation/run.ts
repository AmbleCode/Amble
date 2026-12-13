/**
 * Native preview validation harness.
 *
 * Starts an isolated Amble daemon, clones each pinned public project into a throwaway
 * directory, and drives the real preview control RPC (inspect, select, start, status) plus the
 * local-owner frame channel. It writes machine-readable results and a human matrix.
 *
 *   node --import tsx scripts/native-preview-validation/run.ts \
 *     --root <throwaway root> --out <evidence directory> [--platform android|ios] \
 *     [--projects id,id] [--wait-minutes 40] [--check]
 *
 * --check is the release check: it runs the pinned release-check projects, compares each result
 * with the outcome recorded in the manifest, writes release-check.md and release-check.json, and
 * exits 1 when any result is worse than expected. Better results are reported, never hidden.
 *
 * Everything downloaded is untrusted: it is built only through the preview's own confined
 * build, with the preview's explicit tool environment.
 */
import { execFileSync } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  forbiddenEnvironmentNames,
  harnessChildEnvironment,
  scrubProcessEnvironment,
} from "../../src/features/app-development/native-app-preview/validation/harness-env.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST = path.join(
  here,
  "../../src/features/app-development/native-app-preview/validation/projects.json",
);

interface Options {
  root: string;
  out: string;
  platform?: "android" | "ios";
  projects?: string[];
  waitMinutes: number;
  keepClones: boolean;
  check: boolean;
}

function parseArguments(argv: string[]): Options {
  const values = new Map<string, string>();
  const flags = new Set<string>();
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) throw new Error(`Unexpected argument ${arg}`);
    const name = arg.slice(2);
    if (name === "keep-clones" || name === "check") flags.add(name);
    else values.set(name, argv[++index] ?? "");
  }
  const root = values.get("root");
  const out = values.get("out");
  if (!root || !out) throw new Error("--root and --out are required");
  const platform = values.get("platform");
  if (platform && platform !== "android" && platform !== "ios") {
    throw new Error("--platform must be android or ios");
  }
  return {
    root: path.resolve(root),
    out: path.resolve(out),
    ...(platform ? { platform } : {}),
    ...(values.get("projects") ? { projects: values.get("projects")!.split(",") } : {}),
    waitMinutes: Number(values.get("wait-minutes") ?? "40"),
    keepClones: flags.has("keep-clones"),
    check: flags.has("check"),
  };
}

async function main(): Promise<void> {
  const options = parseArguments(process.argv.slice(2));
  const removed = scrubProcessEnvironment(process.env);
  const leaked = forbiddenEnvironmentNames(harnessChildEnvironment(process.env));
  if (leaked.length > 0) throw new Error(`Child environment still has: ${leaked.join(", ")}`);
  process.stderr.write(
    `harness: removed ${removed.length} environment variables from this process\n`,
  );

  const [{ loadManifest, selectProjects }, { renderMatrix, completeStages }, flow, fetchModule] =
    await Promise.all([
      import("../../src/features/app-development/native-app-preview/validation/projects.js"),
      import("../../src/features/app-development/native-app-preview/validation/matrix.js"),
      import("../../src/features/app-development/native-app-preview/validation/flow.js"),
      import("../../src/features/app-development/native-app-preview/validation/fetch-project.js"),
    ]);
  const { runHarnessProcess } = await import("./process.js");
  const { dependencyInstallCommand } = await import("./install-deps.js");
  const { openLocalOwnerChannel, frameStats, isNonBlank } = await import("./local-frame.js");
  const { createTestPaseoDaemon } = await import("../../src/server/test-utils/paseo-daemon.js");
  const { DaemonClient } = await import("../../src/server/test-utils/daemon-client.js");
  const { desktopDaemonListen } = await import("../../src/server/desktop-daemon-listen.js");

  const manifest = await loadManifest(MANIFEST);
  const projects = selectProjects(manifest, {
    ids: options.projects,
    platform: options.platform,
  }).filter((project) => !options.check || options.projects || project.releaseCheck);
  const platform = (project: (typeof projects)[number]): "android" | "ios" =>
    options.platform ?? (project.platforms.includes("android") ? "android" : "ios");

  await mkdir(options.out, { recursive: true });
  const cloneRoot = path.join(options.root, "clones");
  const scratch = path.join(options.root, "scratch");
  const hooks = path.join(options.root, "no-hooks");
  const daemonHomeRoot = path.join(options.root, "daemon-home");
  await Promise.all(
    [cloneRoot, scratch, hooks, daemonHomeRoot].map((dir) => mkdir(dir, { recursive: true })),
  );
  const childEnvironment = harnessChildEnvironment(process.env);

  const daemonLog: string[] = [];
  const logger = {
    level: "warn",
    warn: (fields: unknown, message?: string) =>
      !/Owner LAN listener/iu.test(message ?? "") &&
      daemonLog.push(`${message ?? ""} ${JSON.stringify(fields).slice(0, 400)}`.trim()),
    error: (fields: unknown, message?: string) =>
      !/Owner LAN listener/iu.test(message ?? "") &&
      daemonLog.push(`ERROR ${message ?? ""} ${JSON.stringify(fields).slice(0, 400)}`.trim()),
    info: () => undefined,
    debug: () => undefined,
    trace: () => undefined,
    fatal: () => undefined,
    child() {
      return logger;
    },
  } as unknown as Parameters<typeof createTestPaseoDaemon>[0] extends infer T
    ? T extends { logger?: infer L }
      ? L
      : never
    : never;

  const daemon = await createTestPaseoDaemon({
    desktopManaged: true,
    paseoHomeRoot: daemonHomeRoot,
    cleanup: false,
    logger,
  });
  const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
  await client.connect();
  await client.fetchAgents({ subscribe: {} });
  await client.fetchWorkspaces({ subscribe: {} });
  const ipcPath = desktopDaemonListen(daemon.paseoHome);

  const startedAt = new Date().toISOString();
  const runs: import("../../src/features/app-development/native-app-preview/validation/matrix.js").ProjectRun[] =
    [];
  let harnessCommit: string | undefined;
  try {
    harnessCommit = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: here,
      encoding: "utf8",
    }).trim();
  } catch {
    harnessCommit = undefined;
  }
  const writeResults = async (finished: boolean) => {
    const run = {
      startedAt,
      ...(finished ? { finishedAt: new Date().toISOString() } : {}),
      host: { platform: process.platform, arch: process.arch, node: process.version },
      ...(harnessCommit ? { harnessCommit } : {}),
      runs,
    };
    await writeFile(path.join(options.out, "matrix.json"), `${JSON.stringify(run, null, 2)}\n`);
    await writeFile(path.join(options.out, "matrix.md"), renderMatrix(run));
  };

  for (const project of projects) {
    const targetPlatform = platform(project);
    const stages: import("../../src/features/app-development/native-app-preview/validation/matrix.js").StageResult[] =
      [];
    const run = { projectId: project.id, platform: targetPlatform, commit: project.sha, stages };
    runs.push(run);
    const record = async <T>(
      stage: import("../../src/features/app-development/native-app-preview/validation/matrix.js").ValidationStage,
      work: () => Promise<{
        value?: T;
        result?: Partial<
          import("../../src/features/app-development/native-app-preview/validation/matrix.js").StageResult
        >;
      } | void>,
    ): Promise<T | undefined> => {
      const began = Date.now();
      const logStart = daemonLog.length;
      process.stderr.write(`[${project.id}] ${stage}...\n`);
      try {
        const out = (await work()) ?? {};
        stages.push({ stage, status: "pass", ms: Date.now() - began, ...out.result });
        return out.value;
      } catch (error) {
        const causes = daemonLog.slice(logStart);
        // The wire code stays generic; the daemon log names the precise refusal.
        const refusal = /NATIVE_IOS_SELECTION_AMBIGUOUS|NATIVE_PREVIEW_UNAVAILABLE/u.exec(
          causes.join(" "),
        )?.[0];
        const text = [
          error instanceof Error ? error.message : String(error),
          causes.length > 0 ? `daemon log: ${causes.slice(-3).join(" | ")}` : "",
        ]
          .filter(Boolean)
          .join("; ");
        stages.push(
          refusal
            ? { stage, status: "refused", ms: Date.now() - began, detail: text }
            : { stage, status: "fail", ms: Date.now() - began, error: text },
        );
        return undefined;
      } finally {
        await writeResults(false);
      }
    };

    const clone = path.join(cloneRoot, project.id);
    const cloned = await record("clone", async () => {
      await rm(clone, { recursive: true, force: true });
      await fetchModule.fetchPinnedProject({
        project,
        root: cloneRoot,
        destination: clone,
        emptyHooksDirectory: hooks,
        run: (command) => runHarnessProcess(command, childEnvironment),
      });
      return { value: true };
    });
    if (!cloned) continue;

    const install = dependencyInstallCommand({
      project,
      cloneRoot: clone,
      scratchDirectory: scratch,
    });
    if (install) {
      const ok = await record("install-deps", async () => {
        const result = await runHarnessProcess(install, childEnvironment, 30 * 60_000);
        if (result.code !== 0) {
          throw new Error(
            `dependency install exited ${result.code}: ${(result.stderr || result.stdout).slice(-600)}`,
          );
        }
        return { value: true };
      });
      if (!ok) continue;
    } else {
      stages.push({
        stage: "install-deps",
        status: "not-applicable",
        detail: "the project needs no JavaScript install",
      });
    }

    const projectDirectory = project.subdir === "." ? clone : path.join(clone, project.subdir);
    const workspace = await record("detect", async () => {
      const opened = await client.openProject(projectDirectory);
      if (!opened.workspace) throw new Error(`openProject: ${opened.error ?? "no workspace"}`);
      const inventory = await flow.inspectProject(client, opened.workspace.id, {
        includeFlutter: project.categories.includes("flutter"),
      });
      const blocked = inventory.requirements.filter(
        (requirement) => requirement.status === "missing" || requirement.status === "unsupported",
      );
      const forPlatform = inventory.targets.filter((target) => target.platform === targetPlatform);
      if (
        forPlatform.length === 0 ||
        blocked.some((requirement) => requirement.id.includes(targetPlatform))
      ) {
        return {
          value: { id: opened.workspace.id, inventory },
          result: {
            status: "refused" as const,
            detail: [
              forPlatform.length === 0 ? `no ${targetPlatform} target found` : "",
              ...blocked.map(
                (requirement) =>
                  `${requirement.label}: ${requirement.status} - ${requirement.detail}`,
              ),
            ]
              .filter(Boolean)
              .join("; "),
            data: {
              targets: inventory.targets.map((target) => target.id),
              requirements: inventory.requirements,
            },
          },
        };
      }
      return {
        value: { id: opened.workspace.id, inventory },
        result: {
          detail: `${forPlatform.length} ${targetPlatform} target(s)`,
          data: { targets: forPlatform },
        },
      };
    });
    if (!workspace || stages.at(-1)?.status !== "pass") continue;

    const choice = flow.chooseSelection(
      workspace.inventory.targets,
      targetPlatform,
      path.basename(projectDirectory),
    );
    stages.push(
      choice.selection
        ? { stage: "select", status: "pass", detail: JSON.stringify(choice.selection) }
        : { stage: "select", status: "refused", detail: choice.reason ?? "no selection" },
    );
    if (!choice.selection) continue;
    run.selection = choice.selection;

    const launchBegan = Date.now();
    daemonLog.length = 0;
    const outcome = await flow.launchAndWait(client, {
      workspaceId: workspace.id,
      selection: choice.selection,
      includeFlutter: project.categories.includes("flutter"),
      waitMs: options.waitMinutes * 60_000,
      pollMs: 2000,
      onPhase: (phase) =>
        process.stderr.write(
          `[${project.id}] phase ${phase} +${Math.round((Date.now() - launchBegan) / 1000)}s\n`,
        ),
    });
    stages.push(...flow.launchStages(outcome, daemonLog));
    await writeResults(false);
    if (outcome.failureCode || !outcome.state) continue;

    await record("first-frame", async () => {
      const channel = await openLocalOwnerChannel({
        socketPath: ipcPath,
        workspaceId: workspace.id,
        targetId: choice.selection!.targetId,
        projectId: outcome.state!.projectId,
      });
      try {
        const began = Date.now();
        const png = await channel.capture({
          width: channel.viewport.width,
          height: channel.viewport.height,
        });
        const stats = await frameStats(png);
        if (!isNonBlank(stats)) {
          throw new Error(`the first frame is blank: ${JSON.stringify(stats)}`);
        }
        const file = path.join(options.out, `${project.id}-first-frame.png`);
        await writeFile(file, png);
        return {
          result: {
            detail: `${stats.width}x${stats.height}, ${stats.distinctLuma} luma levels, first capture ${Date.now() - began} ms`,
            data: { ...stats, file },
          },
        };
      } finally {
        channel.close();
      }
    });

    await client.nativePreview
      .control({ workspaceId: workspace.id, action: { kind: "stop" } })
      .catch(() => undefined);
    completeStages(stages);
  }

  await writeResults(true);
  await client.close();
  await daemon.close();
  if (!options.keepClones) await rm(cloneRoot, { recursive: true, force: true });
  if (options.check) await finishCheck(options.out, projects, runs);
}

async function finishCheck(
  out: string,
  projects: Array<{ id: string; expected?: Partial<Record<"android" | "ios", unknown>> }>,
  runs: Array<{ projectId: string; platform: "android" | "ios" }>,
): Promise<void> {
  const { compareToExpected, checkFailed, renderCheck } =
    await import("../../src/features/app-development/native-app-preview/validation/release-check.js");
  const results = (runs as Parameters<typeof compareToExpected>[0][]).map((run) =>
    compareToExpected(
      run,
      projects.find((project) => project.id === run.projectId)?.expected?.[run.platform] as
        | Parameters<typeof compareToExpected>[1]
        | undefined,
    ),
  );
  await writeFile(
    path.join(out, "release-check.json"),
    `${JSON.stringify(results, null, 2)}
`,
  );
  await writeFile(
    path.join(out, "release-check.md"),
    `${renderCheck(results)}
`,
  );
  process.stderr.write(`${renderCheck(results)}
`);
  if (checkFailed(results)) {
    process.stderr.write("release check: REGRESSED\n");
    process.exit(1);
  }
  process.stderr.write("release check: no regression\n");
}

main().catch((error) => {
  process.stderr.write(
    `harness failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
  );
  process.exit(1);
});
