import type { ServiceScriptConfig } from "../../../utils/worktree.js";
import type { PreviewClassification } from "./classification.js";

export type PreviewLaunchPlan =
  | {
      status: "ready";
      scripts: { preview: ServiceScriptConfig & { port: number }; backend?: ServiceScriptConfig };
    }
  | { status: "manual"; reason: string };

interface LaunchFacts {
  preview: PreviewClassification;
  command: string | null;
  port: number;
  scripts?: Readonly<Record<string, string>>;
}

function isSingleFrontend(command: string) {
  return (
    /^(?:vite|next (?:dev|start)|astro dev|expo start)(?:\s|$)/.test(command) &&
    !/[;&|]/.test(command)
  );
}

export function isServicePort(port: number) {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

function explicitPort(command: string): number | undefined {
  const value = command.match(/(?:^|\s)(?:--port[= ]|PORT=)(\d+)(?:\s|$)/)?.[1];
  if (value === undefined) return undefined;
  const port = Number(value);
  if (!isServicePort(port))
    throw new RangeError("The project script contains an invalid service port");
  return port;
}

function companionService(
  preview: PreviewClassification,
  command: string,
  scripts: Readonly<Record<string, string>>,
): ServiceScriptConfig | undefined {
  if (!isSingleFrontend(command)) return undefined;
  const name = ["dev:server", "dev:backend", "dev:api", "server", "backend", "api"].find(
    (candidate) => candidate !== preview.script && scripts[candidate]?.trim(),
  );
  if (!name) return undefined;
  const port = explicitPort(scripts[name]!);
  return {
    type: "service",
    command: `${preview.packageManager} run ${name}`,
    ...(port ? { port } : {}),
  };
}

function planStaticService(root: string | null, port: number): PreviewLaunchPlan {
  if (!root || !/^(?:\.|[\w.][\w./-]*)$/.test(root) || root.split("/").includes("..")) {
    return { status: "manual", reason: "PREVIEW_CONFIG_INVALID: Review the static app directory." };
  }
  return {
    status: "ready",
    scripts: {
      preview: { type: "service", port, command: `paseo preview serve ${root} --port ${port}` },
    },
  };
}

/** A reviewable config proposal; the core retains all process and workspace ownership. */
export function planPreviewService({
  preview,
  command,
  port,
  scripts = {},
}: LaunchFacts): PreviewLaunchPlan {
  if (!isServicePort(port)) {
    throw new RangeError("Preview port must be an integer between 1 and 65535");
  }
  if (preview.hasPaseoConfig) {
    return {
      status: "manual",
      reason: "Review existing amble.json, lyre.json or paseo.json; it will not be replaced",
    };
  }
  if (preview.kind === "static") return planStaticService(preview.staticRoot, port);
  if (preview.kind !== "web-service") {
    return { status: "manual", reason: "This preview requires a separate launch adapter" };
  }
  if (preview.framework === "flutter") {
    return {
      status: "ready",
      scripts: {
        preview: {
          type: "service",
          port,
          command: `flutter run -d web-server --web-hostname 127.0.0.1 --web-port ${port}`,
        },
      },
    };
  }
  if (!preview.script) {
    return { status: "manual", reason: "This preview requires a separate launch adapter" };
  }
  if (!command?.trim() || !/^[a-zA-Z0-9:_-]+$/.test(preview.script)) {
    return { status: "manual", reason: "A valid project start script is required" };
  }
  const argumentsByCommand: Record<string, string> = {
    vite: `--host 127.0.0.1 --port ${port} --strictPort`,
    "next dev": `--hostname 127.0.0.1 --port ${port}`,
    "next start": `--hostname 127.0.0.1 --port ${port}`,
    "astro dev": `--host 127.0.0.1 --port ${port}`,
    "expo start": `--web --localhost --port ${port}`,
    "expo start --web": `--localhost --port ${port}`,
  };
  // Never append guessed flags to compound commands or override explicit project flags.
  const argumentsForCommand = Object.hasOwn(argumentsByCommand, command)
    ? argumentsByCommand[command]
    : null;
  if (preview.framework === "expo" && !argumentsForCommand && preview.script !== "web") {
    return {
      status: "manual",
      reason: "Select an Expo web script; native launch commands cannot run in the web viewport",
    };
  }
  const separator = preview.packageManager === "npm" ? " --" : "";
  // A root orchestrator already owns its children. Only add a companion to a
  // recognized single frontend command, never duplicate an aggregate dev script.
  const backend = companionService(preview, command, scripts);
  const declaredPort = isSingleFrontend(command) ? explicitPort(command) : undefined;
  return {
    status: "ready",
    scripts: {
      preview: {
        type: "service",
        port: declaredPort ?? port,
        command: `${preview.packageManager} run ${preview.script}${
          argumentsForCommand ? `${separator} ${argumentsForCommand}` : ""
        }`,
      },
      ...(backend ? { backend } : {}),
    },
  };
}
