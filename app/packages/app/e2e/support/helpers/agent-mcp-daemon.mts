/**
 * A test-only daemon for specs that call the agent MCP endpoint as one of the daemon's agents.
 * Each agent's capability is derived from a root the daemon draws at random; this daemon is given
 * one the spec knows, through the dependency the server offers test hosts. Production code and its
 * authentication are unchanged.
 */
import {
  createPaseoDaemon,
  createRootLogger,
  loadConfig,
  resolvePaseoHome,
} from "@getpaseo/server";

const agentMcpAuthToken = process.env.E2E_AGENT_MCP_ROOT;
if (!agentMcpAuthToken) throw new Error("E2E_AGENT_MCP_ROOT is required");

const paseoHome = resolvePaseoHome();
const config = loadConfig(paseoHome);
const logger = createRootLogger({ log: config.log }, { paseoHome, file: false });
const daemon = await createPaseoDaemon(config, logger, { agentMcpAuthToken });
await daemon.start();
process.once("SIGTERM", () => {
  void daemon.stop().finally(() => process.exit(0));
});
