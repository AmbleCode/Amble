/**
 * A test-only daemon for specs that need something from the daemon that its command line does not
 * offer. It uses the dependencies the server gives test hosts, so production code and its
 * authentication are unchanged.
 *
 * - `E2E_AGENT_MCP_ROOT`: the root agent MCP capabilities are derived from, which the daemon
 *   otherwise draws at random, so a spec can call the endpoint as an agent.
 * - `E2E_USAGE_CLOCK_FILE`: a file holding how many milliseconds the usage cache's clock runs
 *   ahead, so a spec can get past the refresh floor and the rate-limit wait without sleeping.
 */
import { readFileSync } from "node:fs";
import {
  createPaseoDaemon,
  createRootLogger,
  loadConfig,
  resolvePaseoHome,
} from "@getpaseo/server";

const agentMcpAuthToken = process.env.E2E_AGENT_MCP_ROOT;
const usageClockFile = process.env.E2E_USAGE_CLOCK_FILE;

function usageSourcesNow(file: string): number {
  try {
    return Date.now() + Number(readFileSync(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return Date.now();
    throw error;
  }
}

const paseoHome = resolvePaseoHome();
const config = loadConfig(paseoHome);
const logger = createRootLogger({ log: config.log }, { paseoHome, file: false });
const daemon = await createPaseoDaemon(config, logger, {
  ...(agentMcpAuthToken ? { agentMcpAuthToken } : {}),
  ...(usageClockFile ? { usageSourcesNow: () => usageSourcesNow(usageClockFile) } : {}),
});
await daemon.start();
process.once("SIGTERM", () => {
  void daemon.stop().finally(() => process.exit(0));
});
