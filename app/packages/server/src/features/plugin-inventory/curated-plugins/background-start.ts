/**
 * Plugins compile one at a time and the bundled add-ons are large, so on a slow first start the
 * load takes minutes. The daemon must report ready without waiting for it: each plugin publishes
 * itself as it loads. Work that needs the plugin providers (unknown-override warnings, agent
 * resume) runs once the load has finished, whether or not it succeeded. A failure is logged and
 * never aborts daemon startup, and the idempotent `start()` still lets any later caller wait.
 */
export interface PluginBackgroundStart {
  start: () => Promise<void>;
  afterLoad: () => void;
  logger: { error: (data: Record<string, unknown>, message: string) => void };
}

export async function startPluginsInBackground(input: PluginBackgroundStart): Promise<void> {
  try {
    await input.start();
  } catch (error) {
    input.logger.error({ err: error, code: "PLUGIN_STARTUP_FAILED" }, "Plugin startup failed");
  }
  input.afterLoad();
}
