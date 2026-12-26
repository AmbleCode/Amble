// Amble's commands and root behaviour, added to the lazily loaded command manifest in cli.ts.
// Everything here must stay cheap to import: each command module loads only when it is invoked.
import { access } from "node:fs/promises";
import { join } from "node:path";
import type { Command } from "commander";
import { withGlobalOptions } from "../utils/command-options.js";
import type { InteractiveDependencies, InteractiveOptions } from "../interactive/contracts.js";
import { configureNavigationHelp } from "./index.js";

export interface CliOptions {
  readonly interactive?: Partial<InteractiveDependencies>;
}

export interface CommandLoadContext {
  readonly program: Command;
  readonly options: CliOptions;
}

export interface CommandManifestEntry {
  readonly name: string;
  readonly args: readonly string[];
  readonly description: string;
  readonly hidden?: boolean;
  readonly load: (context: CommandLoadContext, subArgv?: readonly string[]) => Promise<Command>;
}

// These read the other commands (discovery, completion, in-chat help), so they need all of them.
const FULL_TREE_COMMANDS = new Set(["chat", "resume", "describe", "completion"]);

/** Whether this invocation may inspect commands other than the one it names. */
export function needsFullCommandTree(
  cliArgv: readonly string[],
  targetName: string | null,
  rootStopFlags: ReadonlySet<string>,
): boolean {
  if (targetName !== null) return FULL_TREE_COMMANDS.has(targetName);
  return !cliArgv.some((token) => rootStopFlags.has(token));
}

async function interactiveDependencies({
  program,
  options,
}: CommandLoadContext): Promise<InteractiveDependencies> {
  const [{ Terminal }, { commandHelp }] = await Promise.all([
    import("../interactive/terminal.js"),
    import("./index.js"),
  ]);
  return {
    connect: async (settings) => {
      const { connectToDaemon } = await import("../utils/client.js");
      return connectToDaemon({ target: settings.daemonTarget });
    },
    create: async (prompt, settings) => {
      const { runRunCommand } = await import("../commands/agent/run.js");
      const result = await runRunCommand(prompt, { ...settings, background: true }, program);
      return result.data.agentId;
    },
    send: async (id, prompt, settings) => {
      const { runSendCommand } = await import("../commands/agent/send.js");
      await runSendCommand(id, prompt, { ...settings, wait: false }, program);
    },
    terminal: () => {
      if (!process.stdin.isTTY || !process.stdout.isTTY) {
        throw {
          code: "TTY_REQUIRED",
          message: "Interactive chat needs a terminal.",
          details: "Use run, send, or ls with --json for scripts and pipelines.",
        };
      }
      return new Terminal(
        process.stdin,
        process.stdout,
        program.opts().color !== false && !process.env.NO_COLOR,
      );
    },
    commandHelp: (path) => commandHelp(program, path),
    ...options.interactive,
  };
}

// Setup, the daemon and the desktop app all write config.json into the home they use, and it
// stays there while the daemon is stopped. A home without it has never been set up.
async function isNeverSetUp(home: string): Promise<boolean> {
  try {
    await access(join(home, "config.json"));
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
}

/**
 * Grouped help when piped. In a terminal with no command: first-time setup on a local home that
 * has never been set up, otherwise the home view.
 */
export function configureAmbleRoot(program: Command, options: CliOptions): void {
  configureNavigationHelp(program);
  program.action(
    withGlobalOptions(async (settings: InteractiveOptions, command: Command) => {
      if (!process.stdin.isTTY || !process.stdout.isTTY) {
        command.outputHelp();
        return;
      }
      const target = settings.daemonTarget;
      if (target.kind === "instance" && (await isNeverSetUp(target.home))) {
        const { runOnboard } = await import("../commands/onboard.js");
        await runOnboard({ daemonTarget: target, voice: "ask" });
        return;
      }
      const { runInteractive } = await import("../interactive/session.js");
      await runInteractive(
        undefined,
        settings,
        await interactiveDependencies({ program, options }),
      );
    }),
  );
}

const chat: CommandManifestEntry = {
  name: "chat",
  args: ["[prompt]"],
  description: "Open interactive chat with projects, sessions, and slash commands",
  load: async (context) => {
    const { createChatCommand } = await import("../interactive/index.js");
    return createChatCommand(await interactiveDependencies(context));
  },
};

const resume: CommandManifestEntry = {
  name: "resume",
  args: ["[id]"],
  description: "Search and resume a conversation in the terminal",
  load: async (context) => {
    const { createResumeCommand } = await import("../interactive/index.js");
    return createResumeCommand(await interactiveDependencies(context));
  },
};

const hostAgent: CommandManifestEntry = {
  name: "host-agent",
  args: [],
  description: "Delegate to a connected computer through this desktop owner",
  load: async () => (await import("../commands/host-agent/index.js")).createHostAgentCommand(),
};

const remoteDesktop: CommandManifestEntry = {
  name: "remote-desktop",
  args: [],
  description: "List saved computers and open their remote desktop in Amble Desktop",
  load: async () =>
    (await import("../commands/remote-desktop/index.js")).createRemoteDesktopCommand(),
};

const files: CommandManifestEntry = {
  name: "files",
  args: [],
  description: "Find and read workspace files on a host",
  load: async () => (await import("../commands/files/index.js")).createFilesCommand(),
};

const preview: CommandManifestEntry = {
  name: "preview",
  args: [],
  description: "Inspect, configure and serve Amble app previews",
  load: async () => (await import("../commands/preview/index.js")).createPreviewCommand(),
};

const cloud: CommandManifestEntry = {
  name: "cloud",
  args: [],
  description: "Manage Amble Cloud computers using an explicit control origin and account token",
  load: async () => (await import("../commands/cloud/index.js")).createCloudCommand(),
};

const migrate: CommandManifestEntry = {
  name: "migrate",
  args: [],
  description: "Import data from a previous coding-agent app",
  load: async () => (await import("../commands/migrate/index.js")).createMigrateCommand(),
};

const describe: CommandManifestEntry = {
  name: "describe",
  args: ["[path...]"],
  description: "Describe registered CLI commands without connecting to a computer",
  load: async ({ program }) =>
    (await import("../commands/describe/index.js")).createDescribeCommand(program),
};

const completion: CommandManifestEntry = {
  name: "completion",
  args: ["[shell]"],
  description: "Generate shell completion for bash, zsh, fish, or PowerShell",
  load: async ({ program }) =>
    (await import("../commands/completion/index.js")).createCompletionCommand(program),
};

export function withAmbleCommands(
  upstream: readonly CommandManifestEntry[],
): readonly CommandManifestEntry[] {
  const manifest = [chat, resume, ...upstream];
  const after = (name: string, entry: CommandManifestEntry) => {
    const index = manifest.findIndex((candidate) => candidate.name === name);
    if (index < 0) throw new Error(`CLI_MANIFEST_ANCHOR_MISSING: ${name}`);
    manifest.splice(index + 1, 0, entry);
  };
  after("agent", hostAgent);
  after("host", remoteDesktop);
  after("terminal", files);
  after("script", preview);
  after("speech", cloud);
  after("workspace", migrate);
  return [...manifest, describe, completion];
}
