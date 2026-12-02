import { Command } from "commander";
import { withOutput } from "../../output/index.js";
import { addJsonAndDaemonHostOptions, withGlobalOptions } from "../../utils/command-options.js";
import { runFindCommand } from "./find.js";
import { runGrepCommand } from "./grep.js";
import { runReadCommand } from "./read.js";

/**
 * Workspace file browsing and search. Every command is read-only and runs
 * against the selected host's approved workspace roots; the daemon enforces
 * those boundaries, so nothing here widens filesystem access.
 */
export function createFilesCommand(): Command {
  const files = new Command("files").description("Find and read workspace files on a host");

  addJsonAndDaemonHostOptions(
    files
      .command("find")
      .description("Find workspace files by path")
      .argument("<query>", "Path fragment to match")
      .option("--cwd <path>", "Directory to search (default: current directory)")
      .option("--workspace <workspace-id>", "Use this workspace's directory")
      .option("--limit <n>", "Maximum results (1-100)")
      .option("--dirs", "Include directories as well as files")
      .option("--match <fuzzy|suffix>", "Path match mode (default: fuzzy)"),
  ).action(withOutput(runFindCommand));

  addJsonAndDaemonHostOptions(
    files
      .command("grep")
      .description("Search workspace file contents")
      .argument("<query>", "Text or pattern to find")
      .option("--cwd <path>", "Directory to search (default: current directory)")
      .option("--workspace <workspace-id>", "Use this workspace's directory")
      .option("--limit <n>", "Maximum results (1-100)")
      .option("--scope <glob>", "Restrict the search to a path scope")
      .option("--case", "Match case")
      .option("--word", "Match whole words")
      .option("--regex", "Treat the query as a regular expression"),
  ).action(withOutput(runGrepCommand));

  addJsonAndDaemonHostOptions(
    files
      .command("read")
      .description("Write one workspace file to stdout")
      .argument("<path>", "Path relative to the workspace directory")
      .option("--cwd <path>", "Base directory (default: current directory)")
      .option("--workspace <workspace-id>", "Use this workspace's directory")
      .option("--max-bytes <n>", "Refuse files larger than this many bytes"),
  ).action(withGlobalOptions(runReadCommand));

  return files;
}
