// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PluginServerContext } from "@amble/plugin/server";
import { searchIssues } from "./server/issues";
import { searchIssuesRpc } from "./shared/issues";

export default function contribute(server: PluginServerContext) {
  server.handle(searchIssuesRpc, (input) => searchIssues(input, server));
  return () => {};
}
