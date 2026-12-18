// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { randomInt } from "node:crypto";
import { createServer } from "node:net";

/**
 * Pick a free TCP port for a daemon a test spawns. The daemon binds it a second or more later, and
 * any outgoing connection can take a port from the ephemeral range in between, so choose below it.
 */
export async function getAvailablePort(): Promise<number> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const port = 20_000 + randomInt(10_000);
    const server = createServer();
    const free = await new Promise<boolean>((resolve) => {
      server.once("error", () => resolve(false));
      server.listen(port, "127.0.0.1", () => resolve(true));
    });
    if (!free) continue;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    return port;
  }
  throw new Error("Failed to find a free TCP port");
}
