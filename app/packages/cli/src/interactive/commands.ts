export const interactiveCommands = [
  { value: "/home", label: "Home", hint: "Projects, conversations, and scheduled tasks" },
  {
    value: "/back",
    label: "Return to conversation",
    hint: "Keep the selected chat and its output",
  },
  { value: "/new", label: "New conversation", hint: "Keep the current project and model" },
  { value: "/sessions", label: "Resume conversation", hint: "Search this project's sessions" },
  { value: "/projects", label: "Switch project", hint: "Browse projects on this computer" },
  { value: "/model", label: "Choose model", hint: "Available providers and models" },
  { value: "/permissions", label: "Review permissions", hint: "Decide on a pending request" },
  { value: "/stop", label: "Stop current turn", hint: "Keep the conversation" },
  { value: "/status", label: "Session status", hint: "Refresh the selected agent" },
  { value: "/help", label: "Keyboard and chat help", hint: "Navigation and shortcuts" },
  { value: "/commands", label: "CLI command reference", hint: "All existing command groups" },
  { value: "/connect", label: "Reconnect", hint: "Retry the selected computer" },
  { value: "/exit", label: "Exit Amble", hint: "Running agents stay on the host" },
];

export function completeSlashCommand(text: string): string[] {
  if (!text.startsWith("/") || /\s/.test(text)) return [];
  return interactiveCommands.map((item) => item.value).filter((value) => value.startsWith(text));
}

export function parseInput(input: string): { command: string; argument: string } | null {
  if (!input.startsWith("/")) return null;
  const [command = "", ...words] = input.trim().split(/\s+/);
  const aliases: Record<string, string> = {
    "/": "/palette",
    "/resume": "/sessions",
    "/models": "/model",
    "/clear": "/new",
    "/quit": "/exit",
    "/q": "/exit",
  };
  return { command: aliases[command] ?? command, argument: words.join(" ") };
}

export const chatHelp = [
  "Type a task or follow-up and press Enter. The host owns the conversation.",
  "",
  "Navigation",
  "  /                     Search actions with arrow keys and Enter",
  "  /sessions [id]        Resume a conversation; --all includes other projects",
  "  /projects             Switch the current project",
  "  /new                  Start fresh; the previous agent keeps its work",
  "  /model                Select an available model",
  "  /home                 Refresh projects, sessions, and scheduled tasks",
  "  /back                 Return to the selected conversation",
  "  /commands [path]      Read CLI help, e.g. /commands workspace create",
  "",
  "Controls",
  "  Tab                   Complete a slash command",
  "  Up / Down             Recall this terminal's prompt history",
  "  Alt+Enter / Ctrl+J    Insert a new line",
  "  PageUp / PageDown     Scroll the terminal view",
  "  Escape / /stop        Interrupt the selected turn; preserve your draft",
  "  Ctrl+C                Clear input; with empty input, exit",
  "  Ctrl+D / /exit        Exit; agents continue on the host",
  "",
  "Permissions appear as requests. /permissions opens an explicit decision.",
  "Use existing run/send commands for JSON output, images, and automation.",
];
