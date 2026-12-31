import { join } from "node:path";
import { StatementSync } from "node:sqlite";
import pino from "pino";
import type { AgentClient } from "../agent/agent-sdk-types.js";
import { ClaudeAgentClient } from "../agent/providers/claude/agent.js";
import { createTestPaseoDaemon } from "./paseo-daemon.js";

export interface CrashableDaemonOptions {
  crashBeforeTitleCommit?: string;
  /** The "Keep agents running through restarts" setting. */
  keepAgents: boolean;
}

/**
 * A daemon in its own process with the real provider adapters on scripted CLIs, so a test can
 * kill it as a crash would. Never targets a developer home.
 */
const root = process.argv[2];
if (!root || !process.send) throw new Error("Expected isolated test home and IPC parent");
const options = JSON.parse(process.argv[3] ?? '{"keepAgents":true}') as CrashableDaemonOptions;
if (options.crashBeforeTitleCommit !== undefined) {
  const title = options.crashBeforeTitleCommit;
  const run = StatementSync.prototype.run;
  StatementSync.prototype.run = function (this: StatementSync, ...params) {
    const result = Reflect.apply(run, this, params) as ReturnType<StatementSync["run"]>;
    if (this.sourceSQL.startsWith("INSERT INTO agents (") && params.includes(title)) {
      process.kill(process.pid, "SIGKILL");
    }
    return result;
  };
}
const cli = (name: string) => join(import.meta.dirname, "scripted-cli", `${name}.mjs`);
process.env.CLAUDE_CONFIG_DIR = join(root, "claude");

const logger = pino({ level: "debug" }, pino.destination(join(root, "daemon.log")));
const agentClients: Record<string, AgentClient> = {
  claude: new ClaudeAgentClient({ logger, resolveBinary: async () => cli("claude") }),
};
const daemon = await createTestPaseoDaemon({
  paseoHomeRoot: root,
  workDir: join(root, "work"),
  logger,
  cleanup: false,
  keepAgentsThroughRestart: options.keepAgents,
  resumeOnStartup: true,
  agentClients,
});
process.send({ port: daemon.port, paseoHome: daemon.paseoHome });
process.on("message", (message) => {
  // "restart" is what the supervisor asks of a worker it is about to replace.
  const stopped = message === "restart" ? daemon.daemon.stop({ keepAgents: true }) : daemon.close();
  void stopped.then(
    () => process.exit(0),
    () => process.exit(1),
  );
});
