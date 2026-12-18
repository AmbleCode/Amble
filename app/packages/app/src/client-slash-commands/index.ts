// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { isWeb } from "@/constants/platform";
import type { Agent } from "@/stores/session-store";
import type { WorkspaceDraftTabSetup } from "@/workspace-tabs/model";

export type ClientSlashCommandKind =
  | "archive-agent"
  | "replace-agent-with-draft"
  | "open-orchestration"
  | "side-question"
  | "toggle-pet"
  | "hatch-pet"
  | "send-later"
  | "open-skill-library"
  | "delegate";
export type ClientSlashCommandExecution = "immediate" | "insert";

export interface ClientSlashCommand {
  name: string;
  aliases: readonly string[];
  description: string;
  descriptionKey:
    | "composer.clientCommands.archiveAgent"
    | "composer.clientCommands.freshDraft"
    | "composer.clientCommands.orchestration"
    | "composer.clientCommands.sideQuestion"
    | "composer.clientCommands.togglePet"
    | "composer.clientCommands.hatchPet"
    | "composer.clientCommands.sendLater"
    | "composer.clientCommands.skillLibrary"
    | "composer.clientCommands.delegate";
  argumentHint: string;
  kind: ClientSlashCommandKind;
  execution: ClientSlashCommandExecution;
  /**
   * Whether the command still means what it says when the composer holds
   * attachments. Archiving or replacing a draft would throw those attachments
   * away, so they refuse; opening Orchestrate keeps them, because its "On this
   * computer" run sends the attachments with the task.
   */
  allowsAttachments: boolean;
  /** Offered only where the thing it controls exists; the floating pet is drawn on web and desktop. */
  webOnly?: boolean;
}

export const CLIENT_SLASH_COMMANDS: readonly ClientSlashCommand[] = [
  {
    name: "exit",
    aliases: ["quit", "q"],
    description: "Archive the current agent",
    descriptionKey: "composer.clientCommands.archiveAgent",
    argumentHint: "",
    kind: "archive-agent",
    execution: "immediate",
    allowsAttachments: false,
  },
  {
    name: "clear",
    aliases: ["new"],
    description: "Archive this agent and start a fresh draft",
    descriptionKey: "composer.clientCommands.freshDraft",
    argumentHint: "",
    kind: "replace-agent-with-draft",
    execution: "immediate",
    allowsAttachments: false,
  },
  {
    name: "orchestration",
    aliases: ["orchestrate"],
    description: "Run one task across this host's models and your other devices",
    descriptionKey: "composer.clientCommands.orchestration",
    argumentHint: "",
    kind: "open-orchestration",
    execution: "immediate",
    allowsAttachments: true,
  },
  {
    name: "btw",
    aliases: [],
    description: "Ask a side question without adding it to this conversation",
    descriptionKey: "composer.clientCommands.sideQuestion",
    argumentHint: "<question>",
    kind: "side-question",
    execution: "insert",
    allowsAttachments: false,
  },
  {
    name: "later",
    aliases: [],
    description: "Queue this message for a time or for when usage resets",
    descriptionKey: "composer.clientCommands.sendLater",
    argumentHint: "<2h|9:30 pm|reset> <message>",
    kind: "send-later",
    execution: "insert",
    allowsAttachments: true,
  },
  {
    name: "skills",
    aliases: [],
    description: "Browse ready-made skills and add them to your agents",
    descriptionKey: "composer.clientCommands.skillLibrary",
    argumentHint: "",
    kind: "open-skill-library",
    execution: "immediate",
    allowsAttachments: true,
  },
  {
    name: "delegate",
    aliases: [],
    description: "Hand this chat to another Bot",
    descriptionKey: "composer.clientCommands.delegate",
    argumentHint: "",
    kind: "delegate",
    execution: "immediate",
    allowsAttachments: true,
  },
  {
    name: "pet",
    aliases: [],
    description: "Show or hide the floating pet",
    descriptionKey: "composer.clientCommands.togglePet",
    argumentHint: "",
    kind: "toggle-pet",
    execution: "immediate",
    allowsAttachments: true,
    webOnly: true,
  },
  {
    name: "hatch",
    aliases: [],
    description: "Hatch a new pet from a description",
    descriptionKey: "composer.clientCommands.hatchPet",
    argumentHint: "<describe your pet>",
    kind: "hatch-pet",
    // Picked from the `/` menu it leaves `/hatch ` for the description; the send turns it into the
    // instruction that starts the bundled hatch skill (see composer/hatch-command.ts).
    execution: "insert",
    allowsAttachments: true,
    webOnly: true,
  },
];

/** The commands this device offers. */
export function availableClientSlashCommands(web: boolean = isWeb): readonly ClientSlashCommand[] {
  return CLIENT_SLASH_COMMANDS.filter((command) => web || !command.webOnly);
}

const ORCHESTRATION_COMMAND = CLIENT_SLASH_COMMANDS.find(
  (command) => command.kind === "open-orchestration",
);

/** A trailing `/query`, which is where the `/` menu leaves the command the person picked. */
const TRAILING_COMMAND_QUERY = /(?:^|\s)(\/\S*)\s*$/;

/**
 * The task a person already wrote in the composer, without the command they used to
 * reach orchestration. `Fix CI /orchestrate`, `Fix CI /or` and `/orchestrate Fix CI`
 * all seed `Fix CI`; a bare command seeds nothing, and a command named mid-sentence
 * is part of the task, so it stays.
 */
export function resolveOrchestrationTaskSeed(text: string): string {
  const command = ORCHESTRATION_COMMAND;
  if (!command) return text.trim();

  const tokens = [command.name, ...command.aliases];
  const trailing = text.match(TRAILING_COMMAND_QUERY);
  if (trailing && tokens.some((token) => token.startsWith(trailing[1].slice(1)))) {
    return text.slice(0, trailing.index).trim();
  }
  return text.replace(new RegExp(`^/(?:${tokens.join("|")})(?=\\s|$)`), "").trim();
}

const COMMAND_BY_NAME = new Map<string, ClientSlashCommand>();
for (const command of availableClientSlashCommands()) {
  COMMAND_BY_NAME.set(command.name, command);
  for (const alias of command.aliases) {
    COMMAND_BY_NAME.set(alias, command);
  }
}

export function resolveClientSlashCommand(input: {
  text: string;
  hasAttachments: boolean;
}): ClientSlashCommand | null {
  const trimmed = input.text.trim();
  if (!trimmed.startsWith("/")) {
    return null;
  }

  const commandName = trimmed.slice(1);
  if (!commandName || /\s/.test(commandName)) {
    return null;
  }

  const command = COMMAND_BY_NAME.get(commandName);
  if (!command || (input.hasAttachments && !command.allowsAttachments)) {
    return null;
  }

  return command;
}

export function buildDraftAgentSetup(agent: Agent): WorkspaceDraftTabSetup {
  return {
    provider: agent.provider,
    cwd: agent.cwd,
    modeId: agent.currentModeId ?? agent.runtimeInfo?.modeId ?? null,
    model: agent.model ?? agent.runtimeInfo?.model ?? null,
    thinkingOptionId: agent.thinkingOptionId ?? agent.runtimeInfo?.thinkingOptionId ?? null,
    providerOptions: { ...agent.options },
  };
}
