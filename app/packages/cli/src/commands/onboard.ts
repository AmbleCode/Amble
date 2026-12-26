// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { addLocalDaemonOptions } from "../utils/command-options.js";
import { cancel, confirm, intro, isCancel, log, note, outro, text } from "@clack/prompts";
import { Command, Option } from "commander";
import path from "node:path";
import { DEFAULT_DAEMON_PORT } from "@getpaseo/protocol/daemon-endpoints";
import {
  readPersistedConfig as loadPersistedConfig,
  savePersistedConfig,
  type PersistedConfig,
} from "@getpaseo/server/configuration";
import { readDaemonInstance, waitForDaemonReady } from "@getpaseo/server/daemon-control";
import { withGlobalOptions } from "../utils/command-options.js";
import type { CommandOptions } from "../output/index.js";
import { launchLocalDaemon, parseTimeoutMs } from "./daemon/local-daemon.js";
import { connectToDaemon } from "../utils/client.js";
import { printDirectConnectionGuidance, runPairCommand } from "./daemon/pair.js";

interface OnboardOptions extends CommandOptions {
  port?: string;
  listen?: string;
  relay?: boolean;
  mcp?: boolean;
  hostnames?: string;
  timeout?: string;
  voice?: "ask" | "enable" | "disable";
}

type RawOnboardOptions = OnboardOptions & {
  allowedHosts?: string;
};

type OnboardPersistedConfig = PersistedConfig & {
  features?: PersistedConfig["features"] & {
    dictation?: PersistedConfig["features"] extends { dictation?: infer T }
      ? T & { enabled?: boolean }
      : { enabled?: boolean };
    voiceMode?: PersistedConfig["features"] extends { voiceMode?: infer T }
      ? T & { enabled?: boolean }
      : { enabled?: boolean };
  };
};

class OnboardCancelledError extends Error {}
const plainNoteFormat = (line: string): string => line;
function renderNote(message: string, title: string): void {
  note(message, title, { format: plainNoteFormat });
}

function applyVoiceSelection(
  config: OnboardPersistedConfig,
  enabled: boolean,
): OnboardPersistedConfig {
  return {
    ...config,
    features: {
      ...config.features,
      dictation: {
        ...config.features?.dictation,
        enabled,
      },
      voiceMode: {
        ...config.features?.voiceMode,
        enabled,
      },
    },
  };
}

function resolvePersistedVoiceSelection(config: OnboardPersistedConfig): boolean | null {
  const voiceModeEnabled = config.features?.voiceMode?.enabled;
  if (typeof voiceModeEnabled === "boolean") {
    return voiceModeEnabled;
  }

  const dictationEnabled = config.features?.dictation?.enabled;
  if (typeof dictationEnabled === "boolean") {
    return dictationEnabled;
  }

  return null;
}

async function resolveVoiceSelection(mode: OnboardOptions["voice"]): Promise<boolean> {
  if (mode === "enable") {
    return true;
  }
  if (mode === "disable") {
    return false;
  }

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    log.message("Non-interactive terminal detected; voice setup defaults to disabled.");
    return false;
  }

  const answer = await confirm({
    message: "Enable voice features? (downloads local STT/TTS models in background)",
    active: "Yes",
    inactive: "No",
    initialValue: false,
  });

  if (isCancel(answer)) {
    throw new OnboardCancelledError("Onboarding cancelled by user.");
  }

  return answer;
}

function printNextSteps(paseoHome: string, richUi: boolean): void {
  const daemonLogPath = path.join(paseoHome, "daemon.log");
  const nextStepsLines = [
    "1. Open Amble on this host. Approve another device from Remote Access settings.",
    "2. Help and setup: https://www.amblecode.com/docs/troubleshooting.html#cli",
    "3. Amble releases: https://github.com/AmbleCode/amble-releases/releases",
    `4. Example: amble run --home ${JSON.stringify(paseoHome)} --output-schema schema.json "extract fields"`,
  ];
  const quickReferenceLines = [
    "1. amble --help",
    `2. amble ls --home ${JSON.stringify(paseoHome)}`,
    `3. amble run --home ${JSON.stringify(paseoHome)} "your prompt"`,
    `4. amble status --home ${JSON.stringify(paseoHome)}`,
    `5. Daemon logs: ${daemonLogPath}`,
    `Recommended optional password for TCP: amble daemon set-password --home ${JSON.stringify(paseoHome)}`,
    "Without a password, other local programs and OS users can connect with full owner access.",
    "Local CLI connections use the local credential automatically; restart after setting a password.",
  ];

  if (!richUi) {
    console.log("");
    console.log("Next steps:");
    for (const line of nextStepsLines) {
      console.log(line);
    }
    console.log("");
    console.log("CLI quick reference:");
    for (const line of quickReferenceLines) {
      console.log(line);
    }
    return;
  }

  renderNote(nextStepsLines.join("\n"), "Next steps");
  renderNote(quickReferenceLines.join("\n"), "CLI quick reference");
}

export function onboardCommand(): Command {
  return addLocalDaemonOptions(new Command("onboard"))
    .description("Run first-time setup, start daemon, and print pairing instructions")
    .option("--listen <listen>", "Listen target (host:port, port, or unix socket path)")
    .option("--port <port>", `Port to listen on (default: ${DEFAULT_DAEMON_PORT})`)
    .option("--relay", "Enable relay; device pairing requires separate approval")
    .option("--no-relay", "Disable relay connection")
    .option("--no-mcp", "Disable the Agent MCP HTTP endpoint")
    .option(
      "--hostnames <hosts>",
      'Daemon hostnames (comma-separated, e.g. "myhost,.example.com" or "true" for any)',
    )
    .addOption(new Option("--allowed-hosts <hosts>").hideHelp())
    .option("--timeout <seconds>", "Max time to wait for daemon readiness (default: 600)")
    .option("--voice <mode>", "Voice setup mode: ask, enable, disable", "ask")
    .action(
      withGlobalOptions(async (options: RawOnboardOptions, command: Command) => {
        await runOnboard({
          ...options,
          mcp: command.getOptionValueSource("mcp") === "cli" ? options.mcp : undefined,
          hostnames: options.hostnames ?? options.allowedHosts,
        });
      }),
    );
}

async function resolveAndPersistVoice(
  paseoHome: string,
  options: OnboardOptions,
): Promise<boolean> {
  let persisted = loadPersistedConfig(paseoHome) as OnboardPersistedConfig;
  const persistedVoiceSelection = resolvePersistedVoiceSelection(persisted);
  const shouldPrompt = options.voice === "ask" || options.voice === undefined;
  let voiceEnabled: boolean;
  try {
    voiceEnabled =
      shouldPrompt && persistedVoiceSelection !== null
        ? persistedVoiceSelection
        : await resolveVoiceSelection(options.voice);
  } catch (error) {
    if (error instanceof OnboardCancelledError) {
      cancel("Onboarding cancelled.");
      process.exit(0);
    }
    throw error;
  }

  if (shouldPrompt && persistedVoiceSelection !== null) {
    log.message(`Using saved voice setup from config (${voiceEnabled ? "enabled" : "disabled"}).`);
  }

  persisted = applyVoiceSelection(persisted, voiceEnabled);
  savePersistedConfig(paseoHome, persisted);
  return voiceEnabled;
}

function persistSetupChoices(paseoHome: string, options: OnboardOptions): void {
  const persisted = loadPersistedConfig(paseoHome, { defaultsIfMissing: true });
  if (options.listen || options.port) {
    persisted.daemon = {
      ...persisted.daemon,
      listen: options.listen ?? `127.0.0.1:${options.port}`,
    };
  }
  if (options.relay !== undefined)
    persisted.daemon = {
      ...persisted.daemon,
      relay: { ...persisted.daemon?.relay, enabled: options.relay },
    };
  if (options.mcp !== undefined)
    persisted.daemon = {
      ...persisted.daemon,
      mcp: { ...persisted.daemon?.mcp, enabled: options.mcp },
    };
  if (options.hostnames)
    persisted.daemon = {
      ...persisted.daemon,
      hostnames: options.hostnames === "true" ? true : options.hostnames.split(","),
    };
  savePersistedConfig(paseoHome, persisted);
}

/**
 * Runs the ordinary `daemon pair` approval for someone at the terminal who asks for it. Declining,
 * or a pairing that fails, leaves setup complete.
 */
async function offerPhonePairing(options: OnboardOptions): Promise<void> {
  const wanted = await confirm({
    message: "Pair a phone now? This approves it for full-host owner access, as described above.",
    initialValue: false,
  });
  if (isCancel(wanted) || !wanted) return;
  const deviceName = await text({
    message: "Name this phone",
    initialValue: "My phone",
    validate: (value) => {
      const length = value?.trim().length ?? 0;
      return length > 0 && length <= 80 ? undefined : "Enter 1 to 80 characters.";
    },
  });
  if (isCancel(deviceName)) return;
  const exitCode = process.exitCode;
  try {
    await runPairCommand({
      daemonTarget: options.daemonTarget,
      fullHost: true,
      deviceName,
      relay: options.relay,
    });
  } catch (error) {
    log.error(error instanceof Error ? error.message : String(error));
  } finally {
    process.exitCode = exitCode;
  }
}

export async function runOnboard(options: OnboardOptions): Promise<void> {
  const richUi = process.stdin.isTTY && process.stdout.isTTY;
  if (richUi) {
    intro("Welcome to Amble");
  }

  if (options.listen && options.port) {
    cancel("Cannot use --listen and --port together");
    process.exit(1);
  }

  const timeoutMs = parseTimeoutMs(options.timeout);

  if (options.daemonTarget.kind !== "instance") throw new Error("Onboarding requires a local home");
  const paseoHome = options.daemonTarget.home;
  const alreadyRunning = await readDaemonInstance(paseoHome);
  persistSetupChoices(paseoHome, options);
  if (richUi) {
    renderNote(paseoHome, "Amble home");
  }

  const voiceEnabled = await resolveAndPersistVoice(paseoHome, options);
  log.message(
    voiceEnabled
      ? "Voice features enabled. Local speech models will be downloaded automatically if missing."
      : "Voice features disabled. Local speech models will not be downloaded.",
  );

  if (alreadyRunning) {
    log.message(`Daemon already running (PID ${alreadyRunning.pid}); retaining its supervisor.`);
    const client = await connectToDaemon({ target: options.daemonTarget, timeout: timeoutMs });
    try {
      log.message(JSON.stringify(await client.reloadDaemonConfig()));
    } finally {
      await client.close();
    }
  } else {
    await launchLocalDaemon({ home: paseoHome, timeoutMs });
  }
  const ready = await waitForDaemonReady(paseoHome, { timeoutMs });
  log.message(`Daemon ready on ${ready.listen}`);

  if (options.relay === false) {
    log.message("Relay pairing skipped because --no-relay was provided.");
    printDirectConnectionGuidance();
    printNextSteps(paseoHome, richUi);
    if (richUi) outro("Amble daemon is running.");
    return;
  }

  log.message(
    "To pair a phone, open Amble on it and scan the pairing code this computer shows after you approve the phone.",
  );
  log.message(
    "Pairing requires separate approval. Full-host owner access includes all projects, source files, agents, terminals and host settings, including approval of other devices.",
  );
  log.message(
    `After reviewing that scope, run: amble daemon pair --home ${JSON.stringify(paseoHome)} --full-host --device-name "My device" --relay`,
  );
  if (richUi && !options.json) await offerPhonePairing(options);
  printNextSteps(paseoHome, richUi);
  if (richUi) {
    outro("Amble daemon is running.");
  }
}
