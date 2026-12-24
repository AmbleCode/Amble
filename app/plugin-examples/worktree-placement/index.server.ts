// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { basename, dirname, join } from "node:path";
import type { PluginServerContext } from "@amble/plugin/server";

export default function contribute(server: PluginServerContext) {
  return server.addHook("worktree.create.before", async ({ request }) => ({
    ...request,
    path: join(
      dirname(request.sourceCheckout),
      `${basename(request.sourceCheckout)}.${request.branch.replaceAll("/", "-")}`,
    ),
  }));
}
