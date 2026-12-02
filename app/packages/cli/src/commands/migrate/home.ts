import os from "node:os";
import path from "node:path";
import type { Command } from "commander";
import {
  acquirePidLock,
  readDaemonInstance,
  releasePidLock,
  resolvePaseoHome,
} from "@getpaseo/server/daemon-control";
import {
  migrateHome,
  HomeMigrationError,
  type HomeMigrationReport,
} from "@getpaseo/server/home-migration";
import { createStderrLogger } from "@getpaseo/server/logger";
import type {
  AnyCommandResult,
  CommandError,
  CommandOptions,
  OutputOptions,
  OutputSchema,
  SingleResult,
} from "../../output/index.js";

export interface MigrateHomeOptions extends CommandOptions {
  from?: string;
  dryRun?: boolean;
}

export function addMigrateHomeOptions(cmd: Command): Command {
  return cmd
    .description("Import agents, projects and workspaces from a previous coding-agent app")
    .requiredOption("--from <path>", "Path to the previous home to import from")
    .option("--dry-run", "Report what would be copied without writing anything")
    .addHelpText(
      "after",
      "\nSessions from Claude Code, Codex, OpenCode, Pi and other agents live in their\n" +
        "own stores; import them in the app under Import session, where Select imports\n" +
        "many at once.",
    );
}

function expandHomeDir(input: string): string {
  if (input === "~") return os.homedir();
  if (input.startsWith("~/")) return path.join(os.homedir(), input.slice(2));
  return input;
}

function renderHuman(
  result: AnyCommandResult<HomeMigrationReport>,
  _options: OutputOptions,
): string {
  if (result.type !== "single") return "";
  const report = result.data;
  const lines = [
    report.dryRun ? "Dry run: nothing was written." : "Migration complete.",
    `Source: ${report.sourceHome}`,
    `Target: ${report.targetHome}`,
    `Projects:   ${report.projects.imported} imported, ${report.projects.reused} reused`,
    `Workspaces: ${report.workspaces.imported} imported, ${report.workspaces.reused} reused`,
    `Labels:     ${report.workspaceLabels.imported} imported, ${report.workspaceLabels.reused} reused`,
    `Agents:     ${report.agents.imported} imported, ${report.agents.alreadyPresent} already present, ${report.agents.skippedInternal} internal skipped`,
  ];
  if (report.warnings.length > 0) {
    lines.push(`Warnings (${report.warnings.length}):`);
    for (const warning of report.warnings) {
      lines.push(`  ${warning.id}: ${warning.message}`);
    }
  }
  if (report.failures.length > 0) {
    lines.push(`Failures (${report.failures.length}):`);
    for (const failure of report.failures) {
      lines.push(`  ${failure.kind} ${failure.id}: ${failure.message}`);
    }
  }
  if (report.dryRun) {
    lines.push("Run again without --dry-run to copy this data.");
  }
  return lines.join("\n");
}

export const homeMigrationSchema: OutputSchema<HomeMigrationReport> = {
  idField: "targetHome",
  columns: [
    { header: "SOURCE", field: "sourceHome", width: 40 },
    { header: "TARGET", field: "targetHome", width: 40 },
  ],
  renderHuman,
};

export async function runMigrateHomeCommand(
  options: MigrateHomeOptions,
  _command: Command,
): Promise<SingleResult<HomeMigrationReport>> {
  const from = options.from?.trim();
  if (!from) {
    throw {
      code: "MISSING_SOURCE",
      message: "A source home is required",
      details: "Usage: amble-foundation migrate home --from <previous-home>",
    } satisfies CommandError;
  }

  const sourceHome = path.resolve(expandHomeDir(from));
  const targetHome = options.home
    ? resolvePaseoHome({ ...process.env, AMBLE_HOME: options.home })
    : resolvePaseoHome();
  const dryRun = options.dryRun === true;

  if (sourceHome === targetHome) {
    throw {
      code: "SAME_HOME",
      message: "Source and target home are the same directory",
      details: "Point --from at the previous app's home, not this one",
    } satisfies CommandError;
  }

  const runningDaemon = await readDaemonInstance(targetHome);
  if (runningDaemon) {
    throw {
      code: "DAEMON_RUNNING",
      message: `Amble's daemon for ${targetHome} is running (PID ${runningDaemon.pid}). Quit Amble or stop the daemon, then run this command again.`,
      details: `amble-foundation daemon stop --home ${JSON.stringify(targetHome)}`,
    } satisfies CommandError;
  }

  const logger = createStderrLogger();
  if (!dryRun) {
    await acquirePidLock(targetHome, null, { ownerPid: process.pid });
  }
  try {
    const report = await migrateHome({ sourceHome, targetHome, logger, dryRun });
    return { type: "single", data: report, schema: homeMigrationSchema };
  } catch (error) {
    if (error instanceof HomeMigrationError) {
      throw {
        code: error.code.toUpperCase(),
        message: error.message,
      } satisfies CommandError;
    }
    throw error;
  } finally {
    if (!dryRun) {
      await releasePidLock(targetHome, { ownerPid: process.pid }).catch(() => undefined);
    }
  }
}
