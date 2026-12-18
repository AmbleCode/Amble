import type { Logger } from "pino";
import type { TerminalManager } from "../../../terminal/terminal-manager.js";
import type { TerminalSession } from "../../../terminal/terminal.js";
import { getScriptConfigs, isServiceScript, readPaseoConfig } from "../../../utils/worktree.js";
import { workspaceScriptInput } from "../../../server/session/workspace-scripts/terminal-input.js";
import { normalizeServiceEnvName } from "../../../server/workspace-service-env.js";
import { findFreePort } from "../../../server/service-proxy.js";
import { waitForTerminalBootstrapReadiness } from "../../../server/worktree-bootstrap.js";
import { ambleEnvPair, assignAmbleEnv } from "../../../utils/amble-env.js";
import type { PreviewInstanceAdapters } from "./instances.js";

/** Backend companion names the shared preview launch already recognizes. */
const COMPANION_NAMES = ["backend", "api", "server"] as const;

interface InstanceProcess {
  terminals: TerminalSession[];
  stopping: boolean;
}

interface Peer {
  scriptName: string;
  port: number;
}

/**
 * A per-client instance runs the project's frontend and its companion backend as
 * fresh processes on ports allocated for that one client. It deliberately bypasses
 * the shared workspace-scripts runtime store and service proxy: an instance is a
 * private runtime behind the authenticated viewer bridge, not a workspace service
 * other clients can address. The environment points the frontend at its own
 * backend over loopback, so relative and env-derived API calls stay on the instance.
 */
export function createPreviewInstanceAdapters(deps: {
  terminalManager: TerminalManager;
  logger: Logger;
}): PreviewInstanceAdapters {
  const instances = new Map<string, InstanceProcess>();

  const killAll = (process: InstanceProcess): void => {
    for (const terminal of process.terminals) {
      try {
        deps.terminalManager.killTerminal(terminal.id);
      } catch {
        // A terminal that already exited is not a reason to leave siblings running.
      }
    }
  };

  return {
    async start({ instanceId, target, onExit }) {
      const configResult = await readPaseoConfig(target.repoRoot);
      if (!configResult.ok) throw new Error("PREVIEW_CONFIG_READ");
      const scripts = getScriptConfigs(configResult.config);
      const frontend = scripts.get(target.scriptName);
      if (!frontend || !isServiceScript(frontend)) throw new Error("PREVIEW_CONFIG_INVALID");
      const companionName = COMPANION_NAMES.find((name) => {
        if (name === target.scriptName) return false;
        const script = scripts.get(name);
        return script !== undefined && isServiceScript(script);
      });
      const frontendPort = await findFreePort();
      const backendPort = companionName ? await findFreePort() : null;
      const peers: Peer[] = [{ scriptName: target.scriptName, port: frontendPort }];
      if (companionName && backendPort !== null) {
        peers.push({ scriptName: companionName, port: backendPort });
      }

      const process: InstanceProcess = { terminals: [], stopping: false };
      instances.set(instanceId, process);
      const finish = (): void => {
        if (process.stopping) return;
        process.stopping = true;
        killAll(process);
        instances.delete(instanceId);
        onExit(instanceId);
      };

      const startService = async (scriptName: string, port: number, command: string) => {
        const terminal = await deps.terminalManager.createTerminal({
          cwd: target.repoRoot,
          workspaceId: target.workspaceId,
          name: `preview-instance:${instanceId}:${scriptName}`,
          title: `${scriptName} (client instance)`,
          env: buildInstanceEnv({ scriptName, port, peers }),
        });
        process.terminals.push(terminal);
        terminal.onExit(() => finish());
        await waitForTerminalBootstrapReadiness(terminal);
        terminal.send({ type: "input", data: workspaceScriptInput({ command, service: true }) });
      };

      try {
        if (companionName && backendPort !== null) {
          const companion = scripts.get(companionName);
          if (!companion) throw new Error("PREVIEW_CONFIG_INVALID");
          await startService(companionName, backendPort, companion.command);
        }
        await startService(target.scriptName, frontendPort, frontend.command);
      } catch (error) {
        process.stopping = true;
        killAll(process);
        instances.delete(instanceId);
        throw error;
      }

      deps.logger.info(
        {
          instanceId,
          workspaceId: target.workspaceId,
          scriptName: target.scriptName,
          frontendPort,
          backendPort,
        },
        "Started per-client preview instance",
      );
      return { port: frontendPort, runtimeId: `instance:${instanceId}` };
    },

    async stop({ instanceId }) {
      const process = instances.get(instanceId);
      if (!process) return;
      process.stopping = true;
      instances.delete(instanceId);
      killAll(process);
    },
  };
}

function buildInstanceEnv(input: {
  scriptName: string;
  port: number;
  peers: readonly Peer[];
}): Record<string, string> {
  const env: Record<string, string> = {
    HOST: "127.0.0.1",
    ...ambleEnvPair("PORT", String(input.port)),
  };
  for (const peer of input.peers) {
    const name = normalizeServiceEnvName(peer.scriptName);
    assignAmbleEnv(env, `SERVICE_${name}_PORT`, String(peer.port));
    assignAmbleEnv(env, `SERVICE_${name}_URL`, `http://127.0.0.1:${peer.port}`);
  }
  return env;
}
