import type { LocalModelPrerequisite, LocalModelRunner } from "@getpaseo/protocol/local-model";

export interface LocalModelCommandResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

export interface LocalModelEnvironment {
  run(command: string, args: string[]): Promise<LocalModelCommandResult>;
  hostPlatform: NodeJS.Platform;
  /** Optional loopback API probe for app installs whose CLI is not on PATH. */
  probeOllama?(): Promise<{ models: number } | null>;
}

export interface LocalModelInspectResult {
  runner: LocalModelRunner;
  status: "ready" | "blocked";
  prerequisites: LocalModelPrerequisite[];
}

const DOWNLOAD_URL = {
  ollama: "https://ollama.com/download",
  lmstudio: "https://lmstudio.ai/download",
} as const;

const MODEL_HELP_URL = {
  ollama: "https://docs.ollama.com/context-length",
  lmstudio: "https://lmstudio.ai/docs/app/basics/download-model",
} as const;

const AGENT_HELP_URL = {
  ollama: "https://opencode.ai/docs/providers/#ollama",
  lmstudio: "https://opencode.ai/docs/providers/#lm-studio",
} as const;

const RUNNER_NAME = { ollama: "Ollama", lmstudio: "LM Studio" } as const;

/**
 * Both runners report their installed models as a table with a header row, so the
 * count is the non-empty lines after the first. A missing server makes the command
 * fail, which is how "installed but not running" is detected.
 */
function countModelRows(stdout: string): number {
  const rows = stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return Math.max(0, rows.length - 1);
}

interface RunnerFacts {
  installed: boolean;
  running: boolean;
  models: number;
}

async function probeRunner(
  env: LocalModelEnvironment,
  runner: LocalModelRunner,
): Promise<RunnerFacts> {
  if (runner === "ollama" && env.probeOllama) {
    const service = await env.probeOllama().catch(() => null);
    if (service) return { installed: true, running: true, models: service.models };
  }
  const [command, listArgs] = runner === "ollama" ? ["ollama", ["list"]] : ["lms", ["ls"]];
  const version = await env.run(command, ["--version"]);
  if (!version.ok) return { installed: false, running: false, models: 0 };
  const list = await env.run(command, listArgs);
  return {
    installed: true,
    running: list.ok,
    models: list.ok ? countModelRows(list.stdout) : 0,
  };
}

function runnerInstalled(
  runner: LocalModelRunner,
  facts: RunnerFacts,
  recipe: LocalModelPrerequisite["install"],
): LocalModelPrerequisite {
  if (facts.installed) {
    return {
      id: "runner-installed",
      label: RUNNER_NAME[runner],
      status: "satisfied",
      detail: `${RUNNER_NAME[runner]} is installed on this computer.`,
      fix: null,
      docUrl: DOWNLOAD_URL[runner],
      install: null,
    };
  }
  return {
    id: "runner-installed",
    label: RUNNER_NAME[runner],
    status: "missing",
    detail: `${RUNNER_NAME[runner]} is not installed on this computer.`,
    fix: recipe
      ? `${recipe.label}, or install it yourself and check again.`
      : `Download ${RUNNER_NAME[runner]} from its official site and install it, then check again.`,
    docUrl: DOWNLOAD_URL[runner],
    install: recipe,
  };
}

function runnerRunning(runner: LocalModelRunner, facts: RunnerFacts): LocalModelPrerequisite {
  if (!facts.installed) {
    return {
      id: "runner-running",
      label: `${RUNNER_NAME[runner]} is running`,
      status: "missing",
      detail: `Start ${RUNNER_NAME[runner]} after installing it.`,
      fix: null,
      docUrl: DOWNLOAD_URL[runner],
      install: null,
    };
  }
  if (facts.running) {
    return {
      id: "runner-running",
      label: `${RUNNER_NAME[runner]} is running`,
      status: "satisfied",
      detail: `${RUNNER_NAME[runner]} responded on this computer.`,
      fix: null,
      docUrl: null,
      install: null,
    };
  }
  return {
    id: "runner-running",
    label: `${RUNNER_NAME[runner]} is running`,
    status: "missing",
    detail: `${RUNNER_NAME[runner]} is installed but not responding.`,
    fix: `Open ${RUNNER_NAME[runner]} so its local server starts, then check again.`,
    docUrl: null,
    install: null,
  };
}

function modelAvailable(runner: LocalModelRunner, facts: RunnerFacts): LocalModelPrerequisite {
  if (facts.models > 0) {
    return {
      id: "model-available",
      label: "A model is downloaded",
      status: "satisfied",
      detail: `${facts.models} model${facts.models === 1 ? "" : "s"} found.`,
      fix: null,
      docUrl: MODEL_HELP_URL[runner],
      install: null,
    };
  }
  return {
    id: "model-available",
    label: "A model is downloaded",
    status: "missing",
    detail: `No ${RUNNER_NAME[runner]} model was found yet.`,
    fix:
      runner === "ollama"
        ? "Download one from the Ollama library, then check again. Model files stay on this computer."
        : "Download a model in LM Studio's Discover tab, load it, then check again.",
    docUrl: MODEL_HELP_URL[runner],
    install: null,
  };
}

function agentConfigured(runner: LocalModelRunner): LocalModelPrerequisite {
  return {
    id: "agent-configured",
    label: "A coding agent uses it",
    status: "manual",
    detail:
      "Amble cannot see your agent configuration from here. Connect the model to a coding agent such as OpenCode before it appears in Amble.",
    fix: "Install OpenCode, add the runner as a provider in the global config, and set the exact model identifier shown by the runner.",
    docUrl: AGENT_HELP_URL[runner],
    install: null,
  };
}

/**
 * Probe a local runner and lay out the same checklist shape the store release wizard
 * uses. Every probe is best-effort: a failed one reads as "not ready" instead of
 * throwing, so the guide never shows a dead end.
 */
export async function inspectLocalModel(
  env: LocalModelEnvironment,
  runner: LocalModelRunner,
): Promise<LocalModelInspectResult> {
  const facts = await probeRunner(env, runner);
  const prerequisites: LocalModelPrerequisite[] = [
    runnerInstalled(runner, facts, null),
    runnerRunning(runner, facts),
    modelAvailable(runner, facts),
    agentConfigured(runner),
  ];
  const ready = facts.installed && facts.running && facts.models > 0;
  return { runner, status: ready ? "ready" : "blocked", prerequisites };
}
