// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { confirm, isCancel, log } from "@clack/prompts";
import { Command } from "commander";
import chalk from "chalk";
import { getOrCreateServerId } from "@getpaseo/server/server-id";
import { readDaemonInstance, type DaemonInstance } from "@getpaseo/server/daemon-control";
import { OWNER_PERMISSIONS } from "@getpaseo/server/owner-permissions";
import type { DaemonPermission } from "@getpaseo/protocol/messages";
import { parseConnectionOfferFromUrl } from "@getpaseo/protocol/connection-offer";
import { invitationPermissions } from "@getpaseo/protocol/invitation-permissions";
import { connectToDaemon } from "../../utils/client.js";
import type { DaemonTarget } from "../../utils/daemon-target.js";
import { addJsonAndDaemonHostOptions, withGlobalOptions } from "../../utils/command-options.js";
import { formatPairingInstructions } from "../../output/pairing.js";
import {
  relayRequiresPaidPlan,
  serializeRelayConnectionUri,
} from "@getpaseo/protocol/daemon-endpoints";

interface PairOptions {
  daemonTarget: DaemonTarget;
  json?: boolean;
  relay?: boolean;
  fullHost?: boolean;
  deviceName?: string;
}

export interface PairCommandDependencies {
  resolveOffer: (options: {
    target: DaemonTarget;
    enableRelay?: boolean;
    approval: { label: string; permissions: DaemonPermission[] };
  }) => Promise<PairingOffer>;
  confirmRelay: typeof confirmRelayPairing;
  printDirectGuidance: typeof printDirectConnectionGuidance;
  isInteractive: () => boolean;
  relayRefused: typeof relayRequiresPaidPlan;
  output: PairCommandOutput;
}

export interface PairCommandOutput {
  columns: number | undefined;
  writeStdout(message: string): void;
  writeStderr(message: string): void;
  setExitCode(code: number): void;
  success(message: string): void;
}

export interface PairingOffer {
  relayEnabled: boolean;
  url: string | null;
  qr: string | null;
}

const PAIRING_DAEMON_RPC_TIMEOUT_MS = 1500;

function createProcessOutput(): PairCommandOutput {
  return {
    columns: process.stdout.columns,
    writeStdout(message) {
      process.stdout.write(message);
    },
    writeStderr(message) {
      process.stderr.write(message);
    },
    setExitCode(code) {
      process.exitCode = code;
    },
    success(message) {
      log.success(message);
    },
  };
}

export function pairCommand(): Command {
  return addJsonAndDaemonHostOptions(
    new Command("pair").description(
      "Approve an owner device and print its pairing QR code and link",
    ),
  )
    .option("--relay", "Enable relay without prompting")
    .option("--full-host", "Approve all projects, agents, terminals, files and host settings")
    .option("--device-name <name>", "Name of the approved owner device")
    .allowExcessArguments(false)
    .action(
      withGlobalOptions((options: PairOptions, _command: Command) => runPairCommand(options)),
    );
}

export async function resolveLocalPairingOffer(options: {
  paseoHome: string;
  enableRelay?: boolean;
  approval?: { label: string; permissions: DaemonPermission[] };
}): Promise<PairingOffer> {
  // Modified by Amble: an offline host cannot authorize or persist a reviewed owner grant.
  const instance = await readDaemonInstance(options.paseoHome);
  if (!instance) {
    throw new Error("OWNER_APPROVAL_UNAVAILABLE: Start the daemon before approving a device.");
  }
  return resolveDaemonPairingOffer(
    { kind: "instance", home: options.paseoHome },
    options.enableRelay,
    options.approval,
    { instance, serverId: getOrCreateServerId(options.paseoHome) },
  );
}

async function resolveDaemonPairingOffer(
  target: DaemonTarget,
  enableRelay: boolean | undefined,
  approval: { label: string; permissions: DaemonPermission[] } | undefined,
  expected?: { instance: DaemonInstance; serverId: string },
): Promise<PairingOffer> {
  const client = await connectToDaemon({
    target,
    instance: expected?.instance,
    timeout: PAIRING_DAEMON_RPC_TIMEOUT_MS,
  });

  try {
    const serverInfo = client.getLastServerInfoMessage();
    if (expected && serverInfo?.serverId.trim() !== expected.serverId) {
      throw new Error(
        "The reachable daemon belongs to a different Amble home. Check --home or the daemon listen configuration.",
      );
    }
    if (serverInfo?.features?.daemonStatusRpc !== true) {
      throw new Error("Update the Amble daemon before pairing from this command.");
    }

    let offer = await client.getDaemonPairingOffer({
      approval,
      timeout: PAIRING_DAEMON_RPC_TIMEOUT_MS,
    });
    if (!offer.relayEnabled && enableRelay) {
      if (serverInfo.features.relayConfig !== true) {
        throw new Error("Update the Amble daemon before enabling relay from this command.");
      }
      await client.patchDaemonConfig({ relay: { enabled: true } });
      try {
        offer = await client.getDaemonPairingOffer({
          approval,
          timeout: PAIRING_DAEMON_RPC_TIMEOUT_MS,
        });
      } catch (error) {
        throw new Error(
          "Relay configuration was saved, but fetching the reviewed owner invitation failed.",
          { cause: error },
        );
      }
    }
    return {
      relayEnabled: offer.relayEnabled,
      url: offer.url || null,
      qr: offer.qr ?? null,
    };
  } finally {
    await client.close().catch(() => undefined);
  }
}

export async function confirmRelayPairing(): Promise<boolean> {
  log.message("Your connection is end-to-end encrypted. Amble cannot read your code or messages.");
  log.message("Pairing help: https://www.amblecode.com/docs/troubleshooting.html#pairing");
  const answer = await confirm({
    message: "Enable relay to pair a device?",
    initialValue: false,
  });
  return !isCancel(answer) && answer;
}

export function printDirectConnectionGuidance(): void {
  console.log("Daemon is running with relay off.");
  console.log(
    "Direct connection help: https://www.amblecode.com/docs/troubleshooting.html#pairing",
  );
  console.log(
    "For a direct owner connection, enable Owner LAN in the host's Remote Access settings and select its interface and port. Scan that host's identity QR before entering its pairing code on the other device.",
  );
}

export async function runPairCommand(
  options: PairOptions,
  dependencyOverrides: Partial<PairCommandDependencies> = {},
): Promise<void> {
  const dependencies: PairCommandDependencies = {
    resolveOffer: ({ target, enableRelay, approval }) =>
      target.kind === "instance"
        ? resolveLocalPairingOffer({ paseoHome: target.home, enableRelay, approval })
        : resolveDaemonPairingOffer(target, enableRelay, approval),
    confirmRelay: confirmRelayPairing,
    printDirectGuidance: printDirectConnectionGuidance,
    isInteractive: () => Boolean(process.stdin.isTTY && process.stdout.isTTY),
    relayRefused: relayRequiresPaidPlan,
    output: createProcessOutput(),
    ...dependencyOverrides,
  };

  const target = options.daemonTarget;
  dependencies.output.writeStderr(
    "Full-host owner access permits all projects, source files, agents, terminals and host settings, including approval of other devices.\n",
  );
  dependencies.output.writeStderr(`Permissions: ${OWNER_PERMISSIONS.join(", ")}\n`);
  const label = options.deviceName?.trim();
  if (options.fullHost !== true || !label || label.length > 80) {
    dependencies.output.writeStderr(
      "OWNER_APPROVAL_REQUIRED: Review this scope, then pass --full-host --device-name <name> to approve it.\n",
    );
    dependencies.output.setExitCode(1);
    return;
  }
  // Modified by Amble: request exactly the owner set a host issues. The full permission list
  // adds app.share, which no owner session holds and no owner invitation may carry.
  const approval = { label, permissions: [...OWNER_PERMISSIONS] };
  let pairing = await dependencies.resolveOffer({
    approval,
    target,
    enableRelay: options.relay === true,
  });

  const canPrompt = dependencies.isInteractive() && options.json !== true;
  if (!pairing.relayEnabled && canPrompt) {
    const shouldEnable = await dependencies.confirmRelay();
    if (!shouldEnable) {
      dependencies.printDirectGuidance();
      dependencies.output.writeStderr(`${chalk.yellow("No pairing QR was created.")}\n`);
      dependencies.output.setExitCode(1);
      return;
    }
    pairing = await dependencies.resolveOffer({ target, enableRelay: true, approval });
    dependencies.output.success("Relay enabled");
  }

  await warnIfRelayRefuses(pairing, dependencies);
  outputPairingResult(pairing, options, dependencies.output);
}

/** The link is still printed: upgrading makes the same link work. */
async function warnIfRelayRefuses(
  pairing: PairingOffer,
  { relayRefused, output }: Pick<PairCommandDependencies, "relayRefused" | "output">,
): Promise<void> {
  const offer =
    pairing.relayEnabled && pairing.url ? parseConnectionOfferFromUrl(pairing.url) : null;
  if (!offer || !(await relayRefused(offer))) return;
  output.writeStderr(
    `${chalk.yellow("Relay links need Premium on this computer, so this link will not connect. On the same Wi-Fi, use Nearby.")}\n`,
  );
}

function outputPairingResult(
  pairing: PairingOffer,
  options: PairOptions,
  output: PairCommandOutput,
): void {
  if (pairing.relayEnabled && pairing.url) {
    const offer = parseConnectionOfferFromUrl(pairing.url);
    if (
      !offer?.enrollment ||
      // A code names only what every released app knows.
      invitationPermissions(OWNER_PERMISSIONS).some(
        (permission) => !offer.enrollment?.permissions.includes(permission),
      )
    ) {
      throw new Error(
        "OWNER_HOST_UPDATE_REQUIRED: Update the host and create a reviewed owner invitation again.",
      );
    }
  }
  if (!pairing.relayEnabled || !pairing.url) {
    if (options.json) {
      output.writeStderr(
        `${JSON.stringify({
          code: "RELAY_DISABLED",
          message: "Relay pairing is disabled for this daemon.",
          action:
            'Run amble daemon pair --full-host --device-name "My device" --relay --json with the same --home or --host selector.',
        })}\n`,
      );
    } else {
      output.writeStderr(`${chalk.red("Relay pairing is disabled for this daemon.")}\n`);
      output.writeStderr(
        `${chalk.yellow('Run amble daemon pair --full-host --device-name "My device" --relay with the same --home or --host selector.')}\n`,
      );
    }
    output.setExitCode(1);
    return;
  }

  const offer = parseConnectionOfferFromUrl(pairing.url);
  const connectionUri = offer ? serializeRelayConnectionUri({ offer }) : null;

  if (options.json) {
    output.writeStdout(
      `${JSON.stringify(
        { relayEnabled: pairing.relayEnabled, url: pairing.url, qr: pairing.qr, connectionUri },
        null,
        2,
      )}\n`,
    );
    return;
  }

  output.writeStdout(
    formatPairingInstructions({
      url: pairing.url,
      qr: pairing.qr,
      connectionUri,
      columns: output.columns,
    }),
  );
}
