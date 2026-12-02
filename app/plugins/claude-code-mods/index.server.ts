import type { PluginServerContext, PluginHandlerContext } from "@amble/plugin/server";
import { addMarketplace, listPlugins, managePlugin } from "./shared/contracts.js";
import { createClaudeManager, createRunner } from "./server/integrations/claude/index.js";
import { resolveLaunch } from "./server/launch.js";

export default function contribute(server: PluginServerContext) {
  const lifetime = new AbortController();
  async function operation<T>(
    context: PluginHandlerContext,
    run: (
      manager: ReturnType<typeof createClaudeManager>,
      launch: Awaited<ReturnType<typeof resolveLaunch>>,
    ) => Promise<T>,
  ) {
    const deadline = new AbortController();
    const timeout = setTimeout(
      () =>
        deadline.abort(
          new Error(
            "CLAUDE_MODS_TIMEOUT: The result is unknown because the operation timed out. Check Claude Code and refresh before retrying.",
          ),
        ),
      25_000,
    );
    const signal = AbortSignal.any([lifetime.signal, deadline.signal]);
    let removeAbort = () => {};
    try {
      const launch = await new Promise<Awaited<ReturnType<typeof resolveLaunch>>>(
        (resolve, reject) => {
          const abort = () => reject(signal.reason);
          signal.addEventListener("abort", abort, { once: true });
          removeAbort = () => signal.removeEventListener("abort", abort);
          void resolveLaunch(context).then(resolve, reject);
          if (signal.aborted) abort();
        },
      );
      removeAbort();
      return await run(createClaudeManager(createRunner(signal)), launch);
    } finally {
      removeAbort();
      clearTimeout(timeout);
    }
  }
  let changing = false;
  let cleanupUnconfirmed = false;
  async function change<T>(runChange: () => Promise<T>) {
    if (cleanupUnconfirmed)
      throw new Error(
        "CLAUDE_MODS_CLEANUP_UNCONFIRMED: Check Claude Code and restart this computer's Amble host before making another change; prior command cleanup could not be confirmed.",
      );
    if (changing)
      throw new Error(
        "CLAUDE_MODS_BUSY: Another Claude plugin change is in progress on this computer.",
      );
    changing = true;
    try {
      return await runChange();
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("CLAUDE_MODS_CLEANUP_UNCONFIRMED:"))
        cleanupUnconfirmed = true;
      throw error;
    } finally {
      changing = false;
    }
  }
  server.handle(listPlugins, (_input, context) =>
    operation(context, (manager, launch) => manager.list(launch)),
  );
  server.handle(managePlugin, (input, context) =>
    change(() => operation(context, (manager, launch) => manager.manage(launch, input))),
  );
  server.handle(addMarketplace, (input, context) =>
    change(() =>
      operation(context, (manager, launch) => manager.addMarketplace(launch, input.source)),
    ),
  );
  return () =>
    lifetime.abort(
      new Error(
        "CLAUDE_MODS_UNAVAILABLE: The Claude plugin manager stopped. Check its settings before retrying.",
      ),
    );
}
