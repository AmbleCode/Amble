import { startStaticPreview } from "@getpaseo/server/app-preview";
import type { Command } from "commander";

export async function runServe(
  directory: string,
  options: { port: string; host?: string },
  command: Command,
) {
  if (options.host || command.optsWithGlobals().host)
    throw new Error("PREVIEW_CONFIG_INVALID: Static serving is local-only.");
  const port = Number(options.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("PREVIEW_CONFIG_INVALID: Enter a port from 1 to 65535.");
  const server = await startStaticPreview(directory, port).catch(() => {
    throw new Error(
      "PREVIEW_START_FAILED: Check the static directory and whether its port is in use.",
    );
  });
  await new Promise<void>((resolve) => {
    const close = () => {
      server.closeAllConnections();
      server.close(() => resolve());
    };
    process.once("SIGINT", close);
    process.once("SIGTERM", close);
    server.once("close", () => {
      process.off("SIGINT", close);
      process.off("SIGTERM", close);
      resolve();
    });
  });
}
