// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PluginServerContext } from "@amble/plugin/server";
import { listFindings, readOutline } from "./server/files";
import { findingsRpc, outlineRpc } from "./shared/files";

export default function contribute(server: PluginServerContext) {
  server.handle(findingsRpc, listFindings);
  server.handle(outlineRpc, readOutline);
  return () => {};
}
