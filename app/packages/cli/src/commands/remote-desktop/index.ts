import { Command } from "commander";
import { buildInternalLink } from "@getpaseo/protocol/internal-link";
import {
  withOutput,
  type CommandOptions,
  type CommandResult,
  type OutputSchema,
} from "../../output/index.js";
import { addJsonAndDaemonHostOptions } from "../../utils/command-options.js";
import { connectToDaemon } from "../../utils/client.js";
import { openDesktopWithLink } from "../open.js";
import {
  remoteDesktopComputers,
  requireRemoteDesktopScreen,
  resolveRemoteDesktopComputer,
  type RemoteDesktopComputer,
} from "./resolve.js";

const listSchema: OutputSchema<RemoteDesktopComputer> = {
  idField: "computer",
  columns: [
    { header: "COMPUTER", field: "computer" },
    { header: "NAME", field: "label" },
    { header: "STATUS", field: "status" },
  ],
};

interface OpenResult {
  computer: string;
  name: string;
  screen: string | null;
  link: string;
  status: "opened";
  note: string;
}

const openSchema: OutputSchema<OpenResult> = {
  idField: "computer",
  columns: [
    { header: "COMPUTER", field: "computer" },
    { header: "NAME", field: "name" },
    { header: "SCREEN", field: (row) => row.screen ?? "(choose in app)" },
    { header: "STATUS", field: "status" },
  ],
  renderHuman: (result) => {
    const row = result.type === "single" ? result.data : null;
    if (!row) return "";
    const screen = row.screen ? ` with screen ${row.screen} offered` : "";
    return `Opened ${row.name}'s remote desktop in Amble Desktop${screen}.\n${row.note}\nLink: ${row.link}`;
  },
};

/** What `open` does and does not do, said every time it runs. */
export const REMOTE_DESKTOP_OPEN_NOTE =
  "Nothing was started. Amble Desktop shows the computer and asks for consent, view or control grants as usual.";

interface OpenOptions extends CommandOptions {
  screen?: string;
}

async function listHosts(options: CommandOptions) {
  const client = await connectToDaemon({ target: options.daemonTarget });
  try {
    return (await client.listHosts()).hosts;
  } finally {
    await client.close().catch(() => {});
  }
}

export async function runRemoteDesktopList(
  options: CommandOptions,
): Promise<CommandResult<RemoteDesktopComputer>> {
  return {
    type: "list",
    data: remoteDesktopComputers(await listHosts(options)),
    schema: listSchema,
  };
}

export async function runRemoteDesktopOpen(
  computerArg: string,
  options: OpenOptions,
  launch: (link: string) => Promise<void> = openDesktopWithLink,
): Promise<CommandResult<OpenResult>> {
  const screen = requireRemoteDesktopScreen(options.screen);
  const computer = resolveRemoteDesktopComputer(await listHosts(options), computerArg);
  const link = buildInternalLink({
    kind: "remote-desktop",
    serverId: computer.computer,
    ...(screen ? { screenId: screen } : {}),
  });
  await launch(link);
  return {
    type: "single",
    data: {
      computer: computer.computer,
      name: computer.label,
      screen: screen ?? null,
      link,
      status: "opened",
      note: REMOTE_DESKTOP_OPEN_NOTE,
    },
    schema: openSchema,
  };
}

export function createRemoteDesktopCommand(): Command {
  const command = new Command("remote-desktop").description(
    "List saved computers and open their remote desktop in Amble Desktop",
  );
  addJsonAndDaemonHostOptions(
    command.command("list").description("List saved computers a remote desktop link can open"),
  ).action(
    withOutput((options: CommandOptions, _command: Command) => runRemoteDesktopList(options)),
  );
  addJsonAndDaemonHostOptions(
    command
      .command("open")
      .description("Show a computer's remote desktop in Amble Desktop; starts no session")
      .argument("<computer>", "Server ID, registration ID or exact name")
      .option("--screen <id>", "Offer this screen with one tap in the app"),
  ).action(
    withOutput((computer: string, options: OpenOptions, _command: Command) =>
      runRemoteDesktopOpen(computer, options),
    ),
  );
  return command;
}
