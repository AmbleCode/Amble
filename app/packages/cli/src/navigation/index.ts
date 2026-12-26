import { Command, Help } from "commander";

const groups: Array<[string, string[]]> = [
  ["Start here", ["chat", "resume", "status", "completion", "describe"]],
  [
    "Conversations",
    [
      "run",
      "ls",
      "send",
      "attach",
      "logs",
      "inspect",
      "stop",
      "wait",
      "archive",
      "delete",
      "import",
      "agent",
      "permit",
    ],
  ],
  [
    "Projects and apps",
    ["project", "workspace", "clone", "files", "terminal", "script", "preview"],
  ],
  [
    "Computer and automation",
    [
      "daemon",
      "start",
      "restart",
      "reload",
      "pair",
      "onboard",
      "provider",
      "plugin",
      "speech",
      "schedule",
      "heartbeat",
      "host-agent",
      "remote-desktop",
      "hooks",
      "hub",
      "migrate",
    ],
  ],
];

export function configureNavigationHelp(program: Command): void {
  program.configureHelp({
    formatHelp(command, helper) {
      const ordinary = new Help().formatHelp(command, helper);
      if (command !== program) return ordinary;
      const commands = helper.visibleCommands(command);
      const known = new Set(groups.flatMap(([, names]) => names));
      const sections = [
        ...groups,
        ["More", commands.map((item) => item.name()).filter((name) => !known.has(name))] as [
          string,
          string[],
        ],
      ];
      const width = Math.max(...commands.map((item) => helper.subcommandTerm(item).length), 0);
      const grouped = sections
        .flatMap(([label, names]) => {
          const entries = commands.filter((item) => names.includes(item.name()));
          return entries.length
            ? ["", `${label}:`].concat(
                entries.map(
                  (item) =>
                    `  ${helper.subcommandTerm(item).padEnd(width)}  ${helper.subcommandDescription(item)}`,
                ),
              )
            : [];
        })
        .join("\n");
      return ordinary.slice(0, ordinary.indexOf("Commands:\n")) + "Commands:\n" + grouped + "\n";
    },
  });
  program.showHelpAfterError(
    "Use 'amble --help' to browse commands, or 'amble chat' for interactive navigation.",
  );
  program.addHelpText(
    "after",
    "\nQuick start:\n  amble                 Open the terminal home view (first run: set up this computer)\n  amble chat            Start a conversation\n  amble resume          Search saved conversations\n  amble run --provider <provider> \"task\"  Run a task for scripts\n\nInside chat, type / to search actions. Use '<command> --help' for all options.",
  );
}

export function commandHelp(program: Command, path?: string): string {
  let current = program;
  for (const name of path?.trim().split(/\s+/).filter(Boolean) ?? []) {
    const next = current.commands.find(
      (item) => item.name() === name || item.aliases().includes(name),
    );
    if (!next) return `Unknown command '${name}'.\n\n${current.helpInformation()}`;
    current = next;
  }
  return current.helpInformation();
}
